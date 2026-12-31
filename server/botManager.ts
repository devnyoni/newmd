import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import pino from 'pino';
import QRCode from 'qrcode';
import { Boom } from '@hapi/boom';
import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  Browsers,
  type WASocket,
  type WAVersion,
  type WAMessage,
  type WAMessageKey,
  type proto,
} from '@whiskeysockets/baileys';
import {
  BOT_CONFIG,
  BotSessionSettings,
  DEFAULT_SESSION_SETTINGS,
  formatRuntime,
} from '../shared/botData.ts';
import { handleWhatsAppMessage } from './commands.ts';
import { mongoStore } from './mongoStore.ts';
import { groupSchedule } from './groupSchedule.ts';

export type BotConnectionStatus =
  | 'pairing'
  | 'qr_ready'
  | 'connecting'
  | 'online'
  | 'disconnected'
  | 'error';

export interface PublicBotSession {
  phone: string;
  status: BotConnectionStatus;
  pairingCode: string | null;
  qrDataUrl: string | null;
  connectedAt: number | null;
  lastError: string | null;
  pushName: string | null;
  settings: BotSessionSettings;
  messageCount: number;
}

interface StoredMessageEntry {
  message: proto.IMessage;
  jids: Set<string>;
}

interface InternalBotSession extends PublicBotSession {
  sock: WASocket | null;
  welcomeSent: boolean;
  channelJoined: boolean;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  manualStop: boolean;
  reconnectAttempts: number;
  lastHeartbeat: number;
  loggedOut: boolean;
  herokuSyncTimer: ReturnType<typeof setTimeout> | null;
  presenceTimer: ReturnType<typeof setInterval> | null;
  messageStore: Map<string, StoredMessageEntry>;
  knownJids: Set<string>;
  lastBackupAt: number;
}

export interface ClusterServerStatus {
  id: string;
  name: string;
  url: string;
  count: number;
  online: number;
  limit: number;
  status: 'online' | 'offline';
  local: boolean;
}

export interface ClusterStatusOverview {
  totalServers: number;
  onlineServers: number;
  offlineServers: number;
  totalActive: number;
  totalLimit: number;
  servers: ClusterServerStatus[];
}

export interface ChannelReactResult {
  channelId: string;
  channelJid: string;
  postId: string;
  reacted: number;
  totalSessions: number;
  emojis: string[];
}

const KNOWN_JIDS_LIMIT = 500;
const MAX_SESSIONS_PER_NODE = Math.max(10, Number(process.env.MAX_SESSIONS_PER_NODE) || 100);
const SESSIONS_ROOT = path.resolve(process.cwd(), 'sessions');
const logger = pino({ level: 'silent' });

function parseConfiguredServers(): string[] {
  const raw = process.env.BOT_SERVERS || '';
  return raw
    .split(/[\n,;]+/)
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter((u) => /^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?(?:\/.*)?$/.test(u));
}

export function getCountStatusEmoji(count: number, limit: number): string {
  const pct = limit > 0 ? count / limit : 0;
  if (pct >= 1) return '🔴';
  if (pct >= 0.8) return '🟣';
  if (pct >= 0.6) return '🟡';
  if (pct >= 0.4) return '🟠';
  if (pct >= 0.2) return '🔵';
  return '🟢';
}

function messageJidAliases(rawJids: Array<string | null | undefined>): Set<string> {
  const aliases = new Set<string>();
  for (const jid of rawJids) {
    if (!jid) continue;
    const trimmed = String(jid).trim();
    if (!trimmed) continue;
    aliases.add(trimmed);
    const [userPart, domain] = trimmed.split('@');
    if (domain) {
      const baseUser = userPart.split(':')[0];
      if (baseUser) aliases.add(`${baseUser}@${domain}`);
    }
  }
  return aliases;
}

function atomicWriteFile(filePath: string, data: string) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, data, 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

class BotManager {
  private sessions = new Map<string, InternalBotSession>();
  private logs: string[] = [];
  private listeners = new Set<() => void>();
  private bootTime = Date.now();
  private cachedVersion: WAVersion | undefined;
  private versionFetchedAt = 0;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private pairRequesters = new Map<string, { sock: WASocket; requesterJid: string }>();

  constructor() {
    if (!fs.existsSync(SESSIONS_ROOT)) {
      fs.mkdirSync(SESSIONS_ROOT, { recursive: true });
    }
    mongoStore.setLogger((msg) => this.addLog(msg));
    this.startWatchdog();
  }

  private getMessageStoreLimit(): number {
    const active = this.sessions.size;
    if (active >= 40) return 150;
    if (active >= 10) return 400;
    return 1500;
  }

  private rememberWAMessage(session: InternalBotSession, message: WAMessage) {
    const id = message?.key?.id;
    if (!id || !message.message) return;
    const store = session.messageStore;
    store.delete(id);
    const keyWithAlt = message.key as WAMessageKey & { remoteJidAlt?: string };
    store.set(id, {
      message: message.message,
      jids: messageJidAliases([keyWithAlt.remoteJid, keyWithAlt.remoteJidAlt]),
    });
    const limit = this.getMessageStoreLimit();
    while (store.size > limit) {
      const oldest = store.keys().next().value;
      if (oldest === undefined) break;
      store.delete(oldest);
    }
  }

  private getStoredWAMessage(
    session: InternalBotSession,
    key?: (WAMessageKey & { remoteJidAlt?: string }) | null
  ): proto.IMessage | undefined {
    const id = key?.id;
    const entry = id ? session.messageStore.get(id) : null;
    if (!entry) return undefined;
    const requestedJids = messageJidAliases([key?.remoteJid, key?.remoteJidAlt]);
    if (
      requestedJids.size &&
      entry.jids.size &&
      ![...requestedJids].some((jid) => entry.jids.has(jid))
    ) {
      return undefined;
    }
    session.messageStore.delete(id!);
    session.messageStore.set(id!, entry);
    return entry.message;
  }

  private startWatchdog() {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    // Every 60s: detect dead/stale WebSockets even if status says 'online', recover drops fast, & backup creds
    this.watchdogTimer = setInterval(() => {
      const now = Date.now();
      for (const session of this.sessions.values()) {
        if (session.manualStop || session.loggedOut) continue;

        const credsPath = path.join(SESSIONS_ROOT, session.phone, 'creds.json');
        const hasLocalCreds = fs.existsSync(credsPath);
        const cachedCreds = mongoStore.getCachedCredsJson(session.phone);
        if (!hasLocalCreds && !cachedCreds) continue;

        if (session.status === 'online') {
          const ws = session.sock?.ws as
            | { isOpen?: boolean; readyState?: number }
            | undefined;
          const wsDead =
            !session.sock ||
            ws?.isOpen === false ||
            (typeof ws?.readyState === 'number' && ws.readyState !== 1);

          if (wsDead) {
            this.addLog(`Watchdog detected closed socket for +${session.phone}; reconnecting...`);
            session.lastHeartbeat = now;
            this.startSession(session.phone, 'pairing').catch(() => {});
            continue;
          }

          // Throttle creds.json backup to once every 10 minutes per session so 100+ bots never block the event loop
          if (hasLocalCreds && now - session.lastBackupAt > 10 * 60 * 1000) {
            session.lastBackupAt = now;
            try {
              const raw = fs.readFileSync(credsPath, 'utf-8');
              if (raw.trim().startsWith('{')) {
                atomicWriteFile(`${credsPath}.bak`, raw);
              }
            } catch {
              // ignore backup error
            }
          }
          continue;
        }

        // Recover stalled connecting/disconnected/error registered sessions promptly (45s)
        if (
          (session.status === 'connecting' ||
            session.status === 'disconnected' ||
            session.status === 'error') &&
          !session.reconnectTimer &&
          now - session.lastHeartbeat > 45_000
        ) {
          try {
            const rawCreds = cachedCreds || fs.readFileSync(credsPath, 'utf-8');
            const creds = JSON.parse(rawCreds) as {
              registered?: boolean;
            };
            if (creds.registered) {
              this.addLog(`Watchdog recovering +${session.phone}...`);
              session.lastHeartbeat = now;
              this.startSession(session.phone, 'pairing').catch(() => {});
            }
          } catch {
            if (this.tryRestoreCredsBackup(session.phone)) {
              this.startSession(session.phone, 'pairing').catch(() => {});
            }
          }
        }
      }
    }, 60 * 1000);
    this.watchdogTimer.unref?.();
  }

  getMaxSessions(): number {
    return MAX_SESSIONS_PER_NODE;
  }

  getActiveCount(): number {
    let count = 0;
    for (const s of this.sessions.values()) {
      if (s.status === 'online' || s.status === 'connecting' || s.status === 'pairing' || s.status === 'qr_ready') {
        count += 1;
      }
    }
    return count;
  }

  getOnlineCount(): number {
    let count = 0;
    for (const s of this.sessions.values()) {
      if (s.status === 'online') count += 1;
    }
    return count;
  }

  getOnlineSocket(phone: string): WASocket | null {
    const clean = phone.replace(/\D/g, '');
    const s = this.sessions.get(clean);
    if (!s || s.status !== 'online' || !s.sock) return null;
    return s.sock;
  }

  async getClusterStatus(localUrl = ''): Promise<ClusterStatusOverview> {
    const localCount = this.getActiveCount();
    const localOnline = this.getOnlineCount();
    const servers: ClusterServerStatus[] = [
      {
        id: 'node-1',
        name: 'Server 1',
        url: localUrl || 'local',
        count: localCount,
        online: localOnline,
        limit: MAX_SESSIONS_PER_NODE,
        status: 'online',
        local: true,
      },
    ];

    const remotes = parseConfiguredServers().filter(
      (u) => !localUrl || u.replace(/\/+$/, '') !== localUrl.replace(/\/+$/, '')
    );

    const remoteChecks = await Promise.all(
      remotes.map(async (url, idx): Promise<ClusterServerStatus> => {
        const id = `node-${idx + 2}`;
        const name = `Server ${idx + 2}`;
        try {
          const res = await fetch(`${url}/active`, { signal: AbortSignal.timeout(8000) });
          if (!res.ok) {
            return { id, name, url, count: 0, online: 0, limit: MAX_SESSIONS_PER_NODE, status: 'offline', local: false };
          }
          const data = (await res.json()) as { count?: number; online?: number; limit?: number; error?: string };
          if (data.error) {
            return { id, name, url, count: 0, online: 0, limit: MAX_SESSIONS_PER_NODE, status: 'offline', local: false };
          }
          const count = Number(data.count) || 0;
          const online = Number(data.online) || count;
          const limit = Number(data.limit) || MAX_SESSIONS_PER_NODE;
          return { id, name, url, count, online, limit, status: 'online', local: false };
        } catch {
          return { id, name, url, count: 0, online: 0, limit: MAX_SESSIONS_PER_NODE, status: 'offline', local: false };
        }
      })
    );

    servers.push(...remoteChecks);
    let onlineServers = 0;
    let offlineServers = 0;
    let totalActive = 0;
    let totalLimit = 0;
    for (const s of servers) {
      if (s.status === 'online') onlineServers += 1;
      else offlineServers += 1;
      totalActive += s.count;
      totalLimit += s.limit;
    }
    return {
      totalServers: servers.length,
      onlineServers,
      offlineServers,
      totalActive,
      totalLimit,
      servers,
    };
  }

  async getPairingCodeFromPool(
    phoneRaw: string
  ): Promise<{ code: string | null; status: string; serverName: string; sessionId: string | null; error: string | null }> {
    const clean = phoneRaw.replace(/\D/g, '');
    if (clean.length < 8 || clean.length > 15) {
      return {
        code: null,
        status: 'error',
        serverName: 'Server 1',
        sessionId: null,
        error: 'Invalid phone number. Include country code without + (e.g. 255712345678).',
      };
    }

    const existing = this.sessions.get(clean);
    if (existing?.status === 'online') {
      return {
        code: null,
        status: 'online',
        serverName: 'Server 1',
        sessionId: this.exportSessionString(clean),
        error: null,
      };
    }

    // Use local node if it has capacity (or no extra cluster servers are configured)
    const remotes = parseConfiguredServers();
    if (this.getActiveCount() < MAX_SESSIONS_PER_NODE || remotes.length === 0) {
      const result = await this.startSession(clean, 'pairing');
      return {
        code: result.pairingCode,
        status: result.status,
        serverName: 'Server 1',
        sessionId: result.status === 'online' ? this.exportSessionString(clean) : null,
        error: result.lastError,
      };
    }

    // Otherwise route to the least-loaded healthy remote node in BOT_SERVERS
    const cluster = await this.getClusterStatus();
    const candidates = cluster.servers
      .filter((s) => !s.local && s.status === 'online' && s.count < s.limit)
      .sort((a, b) => a.count / Math.max(1, a.limit) - b.count / Math.max(1, b.limit));

    if (!candidates.length) {
      return {
        code: null,
        status: 'error',
        serverName: 'Cluster Full',
        sessionId: null,
        error: `All servers are currently full (${cluster.totalActive}/${cluster.totalLimit}). Add another node to BOT_SERVERS or try again shortly.`,
      };
    }

    for (const target of candidates) {
      try {
        const res = await fetch(`${target.url}/code?number=${encodeURIComponent(clean)}`, {
          signal: AbortSignal.timeout(22_000),
        });
        if (!res.ok) continue;
        const data = (await res.json()) as { code?: string; status?: string; error?: string };
        if (data.code) {
          return {
            code: data.code,
            status: data.status || 'pairing',
            serverName: target.name,
            sessionId: null,
            error: null,
          };
        }
      } catch {
        // try next healthy node
      }
    }

    return {
      code: null,
      status: 'error',
      serverName: 'Cluster',
      sessionId: null,
      error: 'Could not obtain a pairing code from available servers. Please try again.',
    };
  }

  async sendChannelReactions(postUrl: string, emojis: string[]): Promise<ChannelReactResult> {
    const match = postUrl.trim().match(/^https?:\/\/(?:www\.)?whatsapp\.com\/channel\/([\w-]+)\/(\d+)$/i);
    if (!match) {
      throw new Error('Invalid channel post URL. Use https://whatsapp.com/channel/<CHANNEL_ID>/<POST_ID>');
    }
    const [, inviteId, postId] = match;
    const cleanEmojis = emojis.map((e) => e.trim()).filter(Boolean).slice(0, 10);
    if (!cleanEmojis.length) {
      throw new Error('Provide at least one valid emoji.');
    }

    const onlineSessions = Array.from(this.sessions.values()).filter(
      (s): s is InternalBotSession & { sock: WASocket } => s.status === 'online' && Boolean(s.sock)
    );
    if (!onlineSessions.length) {
      throw new Error('No online bot sessions are currently available to send reactions.');
    }

    let channelJid: string | null = null;
    for (const s of onlineSessions.slice(0, 3)) {
      try {
        const meta = await s.sock.newsletterMetadata('invite', inviteId);
        if (meta?.id) {
          channelJid = meta.id;
          break;
        }
      } catch {
        // try next socket
      }
    }
    if (!channelJid) {
      throw new Error('Could not resolve that WhatsApp channel invite ID.');
    }

    // Cap batch size & run in modest chunks to stay fast and avoid WhatsApp rate limits
    const targets = onlineSessions.slice(0, 50);
    let reacted = 0;
    const chunkSize = 10;
    for (let i = 0; i < targets.length; i += chunkSize) {
      const slice = targets.slice(i, i + chunkSize);
      const results = await Promise.allSettled(
        slice.map((s, offset) => {
          const emoji = cleanEmojis[(i + offset) % cleanEmojis.length];
          return s.sock.newsletterReactMessage(channelJid!, postId, emoji);
        })
      );
      reacted += results.filter((r) => r.status === 'fulfilled').length;
    }

    return {
      channelId: inviteId,
      channelJid,
      postId,
      reacted,
      totalSessions: targets.length,
      emojis: cleanEmojis,
    };
  }

  private tryRestoreCredsBackup(phone: string): boolean {
    const credsPath = path.join(SESSIONS_ROOT, phone, 'creds.json');
    const bakPath = `${credsPath}.bak`;
    if (fs.existsSync(bakPath)) {
      try {
        const bak = fs.readFileSync(bakPath, 'utf-8');
        JSON.parse(bak);
        atomicWriteFile(credsPath, bak);
        this.addLog(`Restored creds.json from backup for +${phone}`);
        return true;
      } catch {
        // backup also invalid
      }
    }
    return false;
  }

  private async getBaileysVersion(): Promise<WAVersion | undefined> {
    const twelveHours = 12 * 60 * 60 * 1000;
    if (this.cachedVersion && Date.now() - this.versionFetchedAt < twelveHours) {
      return this.cachedVersion;
    }
    try {
      const latest = await fetchLatestBaileysVersion();
      this.cachedVersion = latest.version;
      this.versionFetchedAt = Date.now();
    } catch {
      // keep previously cached version if network/GitHub temporarily unavailable
    }
    return this.cachedVersion;
  }

  // Optional: auto-persist SESSION_ID back to Heroku config vars so daily dyno restarts never drop the bot
  private scheduleHerokuSessionSync(phone: string) {
    const apiKey = process.env.HEROKU_API_KEY;
    const appName = process.env.HEROKU_APP_NAME;
    if (!apiKey || !appName) return;

    const session = this.sessions.get(phone);
    if (!session) return;
    if (session.herokuSyncTimer) clearTimeout(session.herokuSyncTimer);

    session.herokuSyncTimer = setTimeout(async () => {
      try {
        const sessionId = this.exportSessionString(phone);
        if (!sessionId) return;
        const res = await fetch(`https://api.heroku.com/apps/${encodeURIComponent(appName)}/config-vars`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: 'application/vnd.heroku+json; version=3',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ SESSION_ID: sessionId }),
          signal: AbortSignal.timeout(10000),
        });
        if (res.ok) {
          this.addLog(`Synced SESSION_ID for +${phone} to Heroku config vars`);
        }
      } catch {
        // ignore transient Heroku API error
      }
    }, 15_000);
    session.herokuSyncTimer.unref?.();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emitChange() {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // ignore listener errors
      }
    }
  }

  addLog(line: string) {
    const timestamp = new Date().toLocaleTimeString('en-GB', { hour12: false });
    this.logs.unshift(`[${timestamp}] ${line}`);
    if (this.logs.length > 80) {
      this.logs.length = 80;
    }
    this.emitChange();
  }

  getLogs(): string[] {
    return this.logs;
  }

  getServerUptimeMs(): number {
    return Date.now() - this.bootTime;
  }

  getPublicSessions(): PublicBotSession[] {
    return Array.from(this.sessions.values()).map((s) => ({
      phone: s.phone,
      status: s.status,
      pairingCode: s.pairingCode,
      qrDataUrl: s.qrDataUrl,
      connectedAt: s.connectedAt,
      lastError: s.lastError,
      pushName: s.pushName,
      settings: s.settings,
      messageCount: s.messageCount,
    }));
  }

  getSession(phone: string): PublicBotSession | null {
    const clean = phone.replace(/\D/g, '');
    const found = this.sessions.get(clean);
    if (!found) return null;
    return {
      phone: found.phone,
      status: found.status,
      pairingCode: found.pairingCode,
      qrDataUrl: found.qrDataUrl,
      connectedAt: found.connectedAt,
      lastError: found.lastError,
      pushName: found.pushName,
      settings: found.settings,
      messageCount: found.messageCount,
    };
  }

  private loadSettings(phone: string): BotSessionSettings {
    const fromMongo = mongoStore.getCachedSettings(phone);
    if (fromMongo) return fromMongo;

    const settingsPath = path.join(SESSIONS_ROOT, phone, 'settings.json');
    if (fs.existsSync(settingsPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
        return { ...DEFAULT_SESSION_SETTINGS, ...parsed };
      } catch {
        // fallback to defaults
      }
    }
    return {
      ...DEFAULT_SESSION_SETTINGS,
      botName: BOT_CONFIG.botName,
      ownerNumber: BOT_CONFIG.ownerNumber,
      prefix: BOT_CONFIG.prefix,
      mode: BOT_CONFIG.mode,
    };
  }

  private saveSettings(phone: string, settings: BotSessionSettings) {
    try {
      const settingsPath = path.join(SESSIONS_ROOT, phone, 'settings.json');
      atomicWriteFile(settingsPath, JSON.stringify(settings, null, 2));
    } catch {
      // ignore read-only disk environments when running with MongoDB
    }
    const existing = this.sessions.get(phone);
    void mongoStore.saveSettings(
      phone,
      settings,
      existing?.pushName ?? undefined,
      existing?.connectedAt ?? undefined
    );
  }

  getActiveSessionsList(): Array<{
    phone: string;
    connectedAt: number | null;
    mode: string;
    pushName: string | null;
  }> {
    return Array.from(this.sessions.values())
      .filter((s) => s.status === 'online')
      .map((s) => ({
        phone: s.phone,
        connectedAt: s.connectedAt,
        mode: s.settings.mode,
        pushName: s.pushName,
      }));
  }

  private rememberKnownJid(session: InternalBotSession, rawJid?: string | null): void {
    if (!rawJid) return;
    if (!/^\d{8,15}@s\.whatsapp\.net$/.test(rawJid)) return;
    if (rawJid === '0@s.whatsapp.net' || rawJid.startsWith('1313555')) return;
    session.knownJids.delete(rawJid);
    session.knownJids.add(rawJid);
    while (session.knownJids.size > KNOWN_JIDS_LIMIT) {
      const oldest = session.knownJids.values().next().value;
      if (!oldest) break;
      session.knownJids.delete(oldest);
    }
  }

  updateSessionSettings(
    phone: string,
    patch: Partial<BotSessionSettings>
  ): BotSessionSettings | null {
    const clean = phone.replace(/\D/g, '');
    const session = this.sessions.get(clean);
    if (!session) return null;
    session.settings = { ...session.settings, ...patch };
    this.saveSettings(clean, session.settings);
    if (('online' in patch || 'offline' in patch) && session.sock && session.status === 'online') {
      const shouldBeOnline = session.settings.online && !session.settings.offline;
      session.sock
        .sendPresenceUpdate(shouldBeOnline ? 'available' : 'unavailable')
        .catch(() => {});
    }
    this.emitChange();
    return session.settings;
  }

  async flushAll() {
    for (const session of this.sessions.values()) {
      if (session.reconnectTimer) clearTimeout(session.reconnectTimer);
      if (session.herokuSyncTimer) clearTimeout(session.herokuSyncTimer);
      if (session.presenceTimer) clearInterval(session.presenceTimer);
      try {
        this.saveSettings(session.phone, session.settings);
      } catch {
        // ignore
      }
    }
    await mongoStore.flushAll();
  }

  async startSession(
    phoneRaw: string,
    method: 'pairing' | 'qr' = 'pairing'
  ): Promise<PublicBotSession> {
    const phone = phoneRaw.replace(/\D/g, '');
    if (phone.length < 8 || phone.length > 15) {
      throw new Error('Enter a valid international phone number without + (e.g. 255610209120).');
    }

    const existing = this.sessions.get(phone);
    if (existing) {
      if (existing.reconnectTimer) {
        clearTimeout(existing.reconnectTimer);
        existing.reconnectTimer = null;
      }
      if (existing.presenceTimer) {
        clearInterval(existing.presenceTimer);
        existing.presenceTimer = null;
      }
      const oldSock = existing.sock;
      existing.sock = null;
      try {
        oldSock?.ev.removeAllListeners('connection.update');
        oldSock?.ev.removeAllListeners('messages.upsert');
        oldSock?.ev.removeAllListeners('group-participants.update');
        oldSock?.end(undefined);
      } catch {
        // ignore
      }
    }

    const sessionDir = path.join(SESSIONS_ROOT, phone);
    if (!fs.existsSync(sessionDir)) {
      fs.mkdirSync(sessionDir, { recursive: true });
    }

    // Validate creds.json before loading; auto-restore backup if corrupt
    const credsPath = path.join(sessionDir, 'creds.json');
    if (fs.existsSync(credsPath)) {
      try {
        JSON.parse(fs.readFileSync(credsPath, 'utf-8'));
      } catch {
        this.tryRestoreCredsBackup(phone);
      }
    }

    const settings = this.loadSettings(phone);
    const sessionState: InternalBotSession = {
      phone,
      status: 'connecting',
      pairingCode: null,
      qrDataUrl: null,
      connectedAt: existing?.connectedAt ?? null,
      lastError: null,
      pushName: existing?.pushName ?? null,
      settings,
      messageCount: existing?.messageCount ?? 0,
      sock: null,
      welcomeSent: existing?.welcomeSent ?? false,
      channelJoined: existing?.channelJoined ?? false,
      reconnectTimer: null,
      manualStop: false,
      reconnectAttempts: existing?.reconnectAttempts ?? 0,
      lastHeartbeat: Date.now(),
      loggedOut: false,
      herokuSyncTimer: existing?.herokuSyncTimer ?? null,
      presenceTimer: null,
      messageStore: existing?.messageStore ?? new Map<string, StoredMessageEntry>(),
      knownJids: existing?.knownJids ?? new Set<string>([`${phone}@s.whatsapp.net`]),
      lastBackupAt: existing?.lastBackupAt ?? 0,
    };
    this.sessions.set(phone, sessionState);
    this.emitChange();

    const useMongo = await mongoStore.init();
    const { state, saveCreds } = useMongo
      ? await mongoStore.createAuthState(phone)
      : await useMultiFileAuthState(sessionDir);
    const version = await this.getBaileysVersion();

    // Web identity while pairing (Android breaks pairing codes), Android 13 once registered
    // so WhatsApp delivers real View-Once media instead of stub messageStubType 2.
    const sock = makeWASocket({
      ...(version ? { version } : {}),
      logger,
      printQRInTerminal: false,
      browser: state.creds.registered
        ? Browsers.android('13')
        : ['Ubuntu', 'Chrome', '20.0.04'],
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      getMessage: async (key) => this.getStoredWAMessage(sessionState, key),
      // Long-lived stability tuning for Heroku (24/7, low RAM, zero history bloat)
      keepAliveIntervalMs: 20_000,
      connectTimeoutMs: 45_000,
      defaultQueryTimeoutMs: 25_000,
      retryRequestDelayMs: 400,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
    });

    sessionState.sock = sock;

    sock.ev.on('creds.update', async () => {
      try {
        await saveCreds();
        if (state.creds.registered) {
          this.scheduleHerokuSessionSync(phone);
        }
      } catch {
        // ignore save race
      }
    });

    let pairingRequested = false;

    const resultPromise = new Promise<PublicBotSession>((resolve) => {
      let resolved = false;
      const safeResolve = () => {
        if (!resolved) {
          resolved = true;
          resolve(this.getSession(phone) || sessionState);
        }
      };

      const timeout = setTimeout(() => {
        safeResolve();
      }, 15000);

      sock.ev.on('connection.update', async (update) => {
        // Ignore events from superseded sockets (prevents reconnect loops!)
        if (sessionState.sock !== sock) return;

        const { connection, lastDisconnect, qr } = update;
        sessionState.lastHeartbeat = Date.now();

        if (qr && method === 'qr') {
          try {
            sessionState.qrDataUrl = await QRCode.toDataURL(qr, {
              width: 320,
              margin: 2,
              color: { dark: '#090b0e', light: '#ffffff' },
            });
            sessionState.status = 'qr_ready';
            this.addLog(`QR code generated for +${phone}`);
            this.emitChange();
            clearTimeout(timeout);
            safeResolve();
          } catch {
            // ignore QR generation error
          }
        }

        if (
          method === 'pairing' &&
          !state.creds.registered &&
          !pairingRequested &&
          (connection === 'connecting' || qr)
        ) {
          pairingRequested = true;
          setTimeout(async () => {
            if (sessionState.sock !== sock || sessionState.manualStop) return;
            try {
              const rawCode = await sock.requestPairingCode(phone);
              const formatted =
                rawCode.length === 8
                  ? `${rawCode.slice(0, 4)}-${rawCode.slice(4)}`
                  : rawCode;
              sessionState.pairingCode = formatted;
              sessionState.status = 'pairing';
              sessionState.lastError = null;
              this.addLog(`Pairing code generated for +${phone}: ${formatted}`);
              this.emitChange();
              clearTimeout(timeout);
              safeResolve();
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : String(err);
              sessionState.status = 'error';
              sessionState.lastError = `Could not generate pairing code: ${msg}`;
              this.addLog(`Pairing failed for +${phone}: ${msg}`);
              this.emitChange();
              clearTimeout(timeout);
              safeResolve();
            }
          }, 1500);
        }

        if (connection === 'open') {
          sessionState.status = 'online';
          sessionState.connectedAt = sessionState.connectedAt || Date.now();
          sessionState.reconnectAttempts = 0;
          sessionState.loggedOut = false;
          sessionState.pairingCode = null;
          sessionState.qrDataUrl = null;
          sessionState.lastError = null;
          sessionState.pushName = sock.user?.name || BOT_CONFIG.botName;
          this.saveSettings(phone, sessionState.settings);
          this.scheduleHerokuSessionSync(phone);
          this.addLog(`Auto-deployed & online: +${phone}`);
          this.emitChange();
          clearTimeout(timeout);
          safeResolve();

          // Safely back up creds.json immediately after opening
          try {
            if (fs.existsSync(credsPath)) {
              atomicWriteFile(`${credsPath}.bak`, fs.readFileSync(credsPath, 'utf-8'));
            }
          } catch {
            // ignore
          }

          // Auto-join official WhatsApp Newsletter channel once per linked session
          if (!sessionState.channelJoined && BOT_CONFIG.channelJid) {
            sessionState.channelJoined = true;
            try {
              await sock.newsletterFollow(BOT_CONFIG.channelJid);
              this.addLog(`Auto-joined channel ${BOT_CONFIG.channelJid} for +${phone}`);
            } catch {
              this.addLog(`Channel follow skipped/already joined for +${phone}`);
            }
          }

          // Seed real human contact JIDs from participating groups so .pstatus works right after restart
          void (async () => {
            try {
              const groups = await sock.groupFetchAllParticipating();
              for (const g of Object.values(groups || {})) {
                for (const p of g.participants || []) {
                  const pn = (p as { phoneNumber?: string }).phoneNumber;
                  if (pn) this.rememberKnownJid(sessionState, pn);
                  else if (p.id?.endsWith('@s.whatsapp.net')) this.rememberKnownJid(sessionState, p.id);
                  if (sessionState.knownJids.size >= 200) return;
                }
              }
            } catch {
              // ignore non-critical contact seed failure
            }
          })();

          // Always Online presence push + periodic keep-alive every 45s
          if (sessionState.presenceTimer) {
            clearInterval(sessionState.presenceTimer);
            sessionState.presenceTimer = null;
          }
          const pushPresence = () => {
            sessionState.lastHeartbeat = Date.now();
            const shouldBeOnline = sessionState.settings.online && !sessionState.settings.offline;
            sock.sendPresenceUpdate(shouldBeOnline ? 'available' : 'unavailable').catch(() => {});
          };
          pushPresence();
          sessionState.presenceTimer = setInterval(() => {
            if (sessionState.sock !== sock || sessionState.status !== 'online') {
              if (sessionState.presenceTimer) {
                clearInterval(sessionState.presenceTimer);
                sessionState.presenceTimer = null;
              }
              return;
            }
            pushPresence();
          }, 45_000);
          if (sessionState.presenceTimer.unref) sessionState.presenceTimer.unref();

          // If this device was paired via `.pair <number>` inside WhatsApp, deliver SESSION_ID to requester
          const requester = this.pairRequesters.get(phone);
          if (requester) {
            this.pairRequesters.delete(phone);
            const exportedId = this.exportSessionString(phone);
            if (exportedId) {
              requester.sock
                .sendMessage(requester.requesterJid, {
                  text: [
                    `*╭┈───〔 ${BOT_CONFIG.botName} SESSION_ID 〕┈───⊷*`,
                    `*├✦ Number:* +${phone}`,
                    `*├✦ Status:* Linked & Deployed ✓`,
                    `*├✦ Channel:* Auto-Joined ✓`,
                    `*╰───────────────────────⊷*`,
                    ``,
                    exportedId,
                    ``,
                    `_Copy the full SESSION_ID above and paste it into Heroku Config Vars (SESSION_ID) to keep your bot online across restarts._`,
                  ].join('\n'),
                })
                .catch(() => {});
              this.addLog(`Delivered SESSION_ID for +${phone} via WhatsApp .pair`);
            }
          }

          sessionState.welcomeSent = true;
        }

        if (connection === 'close') {
          const statusCode = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;
          if (sessionState.presenceTimer) {
            clearInterval(sessionState.presenceTimer);
            sessionState.presenceTimer = null;
          }

          if (sessionState.manualStop) {
            sessionState.status = 'disconnected';
            this.emitChange();
            return;
          }

          if (statusCode === DisconnectReason.loggedOut) {
            sessionState.status = 'disconnected';
            sessionState.loggedOut = true;
            sessionState.lastError = 'Device logged out from WhatsApp. Link again to redeploy.';
            this.addLog(`Device +${phone} logged out from WhatsApp.`);
            this.emitChange();
            clearTimeout(timeout);
            safeResolve();
            return;
          }

          if (!state.creds.registered && !pairingRequested) {
            sessionState.status = 'error';
            sessionState.lastError =
              'WhatsApp connection closed before pairing finished. Please try again.';
            this.emitChange();
            clearTimeout(timeout);
            safeResolve();
            return;
          }

          // Smart reconnect backoff policy (never stops trying for transient drops!)
          sessionState.reconnectAttempts += 1;
          let delayMs: number;
          if (statusCode === DisconnectReason.restartRequired) {
            delayMs = 1500;
          } else if (statusCode === DisconnectReason.connectionReplaced) {
            // Avoid hammering if another instance temporarily took over
            delayMs = 45_000;
            sessionState.lastError = 'Connection replaced temporarily — retrying in 45s.';
          } else if (statusCode === DisconnectReason.badSession) {
            this.tryRestoreCredsBackup(phone);
            delayMs = 10_000;
          } else {
            // Exponential backoff: 3s, 6s, 12s, 24s, 48s, capped at 60s + small jitter
            const exp = Math.min(60_000, 3000 * Math.pow(2, Math.min(sessionState.reconnectAttempts - 1, 5)));
            delayMs = exp + Math.floor(Math.random() * 1000);
          }

          sessionState.status = 'connecting';
          this.addLog(
            `Reconnecting +${phone} in ${(delayMs / 1000).toFixed(1)}s (code ${statusCode ?? 'net'}, try #${sessionState.reconnectAttempts})...`
          );
          this.emitChange();

          if (sessionState.reconnectTimer) clearTimeout(sessionState.reconnectTimer);
          sessionState.reconnectTimer = setTimeout(() => {
            sessionState.reconnectTimer = null;
            if (!sessionState.manualStop && !sessionState.loggedOut) {
              this.startSession(phone, 'pairing').catch(() => {});
            }
          }, delayMs);
        }
      });

      sock.ev.on('messages.upsert', async (upsert) => {
        if (sessionState.sock !== sock) return;
        // Remember every incoming message (including view-once) before handling or filtering
        for (const incoming of upsert.messages || []) {
          this.rememberWAMessage(sessionState, incoming);
        }
        const isNotify = upsert.type === 'notify';
        const isAppend = upsert.type === 'append';
        if (!isNotify && !isAppend) return;
        sessionState.lastHeartbeat = Date.now();
        const messagesToProcess = isNotify
          ? upsert.messages
          : (upsert.messages || []).filter((m) => m.key?.remoteJid === 'status@broadcast');
        if (messagesToProcess.length === 0) return;
        void Promise.allSettled(
          messagesToProcess.map(async (msg) => {
            sessionState.messageCount += 1;
            this.rememberKnownJid(sessionState, msg.key.remoteJid);
            this.rememberKnownJid(sessionState, msg.key.participant);
            this.rememberKnownJid(sessionState, (msg.key as { participantAlt?: string }).participantAlt);
            try {
              await handleWhatsAppMessage({
                sock,
                msg,
                settings: sessionState.settings,
                runtimeMs: sessionState.connectedAt
                  ? Date.now() - sessionState.connectedAt
                  : this.getServerUptimeMs(),
                sessionPhone: phone,
                updateSettings: (patch) => {
                  sessionState.settings = { ...sessionState.settings, ...patch };
                  this.saveSettings(phone, sessionState.settings);
                  if (('online' in patch || 'offline' in patch) && sessionState.sock === sock) {
                    const shouldBeOnline = sessionState.settings.online && !sessionState.settings.offline;
                    sock
                      .sendPresenceUpdate(shouldBeOnline ? 'available' : 'unavailable')
                      .catch(() => {});
                  }
                  this.emitChange();
                  return sessionState.settings;
                },
                onLog: (entry) => this.addLog(entry),
                getStoredMessage: (key) => this.getStoredWAMessage(sessionState, key),
                exportSession: (targetPhone) => this.exportSessionString(targetPhone),
                getActiveSessions: () => this.getActiveSessionsList(),
                getKnownStatusJids: () => Array.from(sessionState.knownJids),
                getClusterStatus: () => this.getClusterStatus(),
                sendChannelReactions: (postUrl, emojis) => this.sendChannelReactions(postUrl, emojis),
                requestPair: async (targetPhone, requesterJid) => {
                  const clean = targetPhone.replace(/\D/g, '');
                  if (clean.length < 8 || clean.length > 15) {
                    return {
                      status: 'error',
                      pairingCode: null,
                      sessionId: null,
                      error: 'Invalid phone number. Include country code without + (e.g. 255712345678).',
                    };
                  }
                  const existingSession = this.sessions.get(clean);
                  if (existingSession?.status === 'online') {
                    return {
                      status: 'online',
                      pairingCode: null,
                      sessionId: this.exportSessionString(clean),
                      error: null,
                    };
                  }
                  if (this.getActiveCount() >= MAX_SESSIONS_PER_NODE && parseConfiguredServers().length > 0) {
                    const pooled = await this.getPairingCodeFromPool(clean);
                    return {
                      status: pooled.status,
                      pairingCode: pooled.code,
                      sessionId: pooled.sessionId,
                      error: pooled.error,
                      serverName: pooled.serverName,
                    };
                  }
                  this.pairRequesters.set(clean, { sock, requesterJid });
                  const result = await this.startSession(clean, 'pairing');
                  return {
                    status: result.status,
                    pairingCode: result.pairingCode,
                    sessionId: result.status === 'online' ? this.exportSessionString(clean) : null,
                    error: result.lastError,
                    serverName: 'Server 1',
                  };
                },
              });
            } catch (err: unknown) {
              const m = err instanceof Error ? err.message : String(err);
              this.addLog(`Command error on +${phone}: ${m}`);
            }
          })
        );
      });

      sock.ev.on('group-participants.update', async (ev) => {
        if (sessionState.sock !== sock) return;
        if (!sessionState.settings.welcome && !sessionState.settings.goodbye) return;
        try {
          const meta = await sock.groupMetadata(ev.id);
          const memberCount = meta.participants?.length ?? 0;
          const nowEat = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Africa/Dar_es_Salaam',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }).format(new Date());
          const contextInfo = {
            forwardingScore: 999,
            isForwarded: true,
            forwardedNewsletterMessageInfo: {
              newsletterJid: BOT_CONFIG.channelJid,
              newsletterName: sessionState.settings.botName,
              serverMessageId: 143,
            },
          };

          for (const participant of ev.participants) {
            const pId =
              typeof participant === 'string'
                ? participant
                : (participant as { id: string }).id;
            this.rememberKnownJid(sessionState, pId);
            const num = pId.split('@')[0].split(':')[0];

            let ppUrl = BOT_CONFIG.botImage;
            try {
              const fetched = await sock.profilePictureUrl(pId, 'image');
              if (fetched) ppUrl = fetched;
            } catch {
              // keep BOT_CONFIG.botImage fallback
            }

            if (ev.action === 'add' && sessionState.settings.welcome) {
              const welcomeText = [
                `╔══════════════════════════╗`,
                `║   ✨ *ᴡᴇʟᴄᴏᴍᴇ ᴛᴏ ᴛʜᴇ ɢʀᴏᴜᴘ* ✨`,
                `╠══════════════════════════╣`,
                `║ 👋 *ʜᴇʟʟᴏ:* @${num}`,
                `║ 🏷️ *ɢʀᴏᴜᴘ:* ${meta.subject}`,
                `║ 👥 *ᴍᴇᴍʙᴇʀs:* #${memberCount}`,
                `║ 🕒 *ᴛɪᴍᴇ:* ${nowEat} EAT`,
                `╠══════════════════════════╣`,
                `║ 🌟 _Feel at home, respect everyone_`,
                `║    _and enjoy your stay!_`,
                `╚══════════════════════════╝`,
                `> ⚡ *${sessionState.settings.botName}*`,
              ].join('\n');

              await sock
                .sendMessage(ev.id, {
                  image: { url: ppUrl },
                  caption: welcomeText,
                  mentions: [pId],
                  contextInfo,
                })
                .catch(async () => {
                  await sock
                    .sendMessage(ev.id, {
                      text: welcomeText,
                      mentions: [pId],
                      contextInfo,
                    })
                    .catch(() => {});
                });
            } else if (ev.action === 'remove' && sessionState.settings.goodbye) {
              const goodbyeText = [
                `╔══════════════════════════╗`,
                `║      👋 *ɢᴏᴏᴅʙʏᴇ ᴍᴇᴍʙᴇʀ*      ║`,
                `╠══════════════════════════╣`,
                `║ 🚶 *ᴜsᴇʀ:* @${num}`,
                `║ 🏷️ *ɢʀᴏᴜᴘ:* ${meta.subject}`,
                `║ 👥 *ʀᴇᴍᴀɪɴɪɴɢ:* ${memberCount}`,
                `║ 🕒 *ᴛɪᴍᴇ:* ${nowEat} EAT`,
                `╠══════════════════════════╣`,
                `║ 🕊️ _We wish you all the best_`,
                `║    _wherever you go!_`,
                `╚══════════════════════════╝`,
                `> ⚡ *${sessionState.settings.botName}*`,
              ].join('\n');

              await sock
                .sendMessage(ev.id, {
                  image: { url: ppUrl },
                  caption: goodbyeText,
                  mentions: [pId],
                  contextInfo,
                })
                .catch(async () => {
                  await sock
                    .sendMessage(ev.id, {
                      text: goodbyeText,
                      mentions: [pId],
                      contextInfo,
                    })
                    .catch(() => {});
                });
            }
          }
        } catch {
          // ignore group event errors
        }
      });
    });

    return resultPromise;
  }

  async stopSession(phoneRaw: string, removeFiles = false): Promise<void> {
    const phone = phoneRaw.replace(/\D/g, '');
    const session = this.sessions.get(phone);
    if (session) {
      session.manualStop = true;
      if (session.reconnectTimer) {
        clearTimeout(session.reconnectTimer);
        session.reconnectTimer = null;
      }
      if (session.herokuSyncTimer) {
        clearTimeout(session.herokuSyncTimer);
        session.herokuSyncTimer = null;
      }
      if (session.presenceTimer) {
        clearInterval(session.presenceTimer);
        session.presenceTimer = null;
      }
      const oldSock = session.sock;
      session.sock = null;
      try {
        if (removeFiles) {
          await oldSock?.logout().catch(() => {});
        }
        oldSock?.end(undefined);
      } catch {
        // ignore
      }
      if (removeFiles) {
        this.sessions.delete(phone);
      } else {
        session.status = 'disconnected';
      }
    }
    if (removeFiles) {
      const dir = path.join(SESSIONS_ROOT, phone);
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
      groupSchedule.clearSessionSchedules(phone);
      await mongoStore.deleteSession(phone);
      this.addLog(`Removed bot session +${phone}`);
    } else {
      this.addLog(`Stopped bot session +${phone}`);
    }
    this.emitChange();
  }

  // Uses gzip compression so Heroku SESSION_ID config var stays compact & reliable
  exportSessionString(phoneRaw: string): string | null {
    const phone = phoneRaw.replace(/\D/g, '');
    let raw = mongoStore.getCachedCredsJson(phone);
    if (!raw) {
      const credsPath = path.join(SESSIONS_ROOT, phone, 'creds.json');
      if (!fs.existsSync(credsPath)) return null;
      raw = fs.readFileSync(credsPath, 'utf-8');
    }
    const gz = zlib.gzipSync(Buffer.from(raw, 'utf-8')).toString('base64');
    return `XERO-SESSION-GZ~${gz}`;
  }

  async importSessionString(sessionStr: string): Promise<PublicBotSession> {
    const trimmed = sessionStr.trim();
    let decoded: string;
    if (trimmed.startsWith('XERO-SESSION-GZ~')) {
      const b64 = trimmed.slice('XERO-SESSION-GZ~'.length);
      decoded = zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf-8');
    } else {
      const b64 = trimmed.startsWith('XERO-SESSION~')
        ? trimmed.slice('XERO-SESSION~'.length)
        : trimmed;
      decoded = Buffer.from(b64, 'base64').toString('utf-8');
    }

    const parsed = JSON.parse(decoded) as { me?: { id?: string } };
    const jid = parsed?.me?.id;
    if (!jid) {
      throw new Error('Invalid XERO-SESSION string: missing device credentials.');
    }
    const phone = jid.split('@')[0].split(':')[0].replace(/\D/g, '');
    const credsPath = path.join(SESSIONS_ROOT, phone, 'creds.json');
    const formatted = JSON.stringify(parsed, null, 2);
    try {
      atomicWriteFile(credsPath, formatted);
      atomicWriteFile(`${credsPath}.bak`, formatted);
    } catch {
      // ignore if filesystem is read-only
    }
    await mongoStore.saveImportedCreds(phone, formatted);
    this.addLog(`Imported session credentials for +${phone}`);
    return this.startSession(phone, 'pairing');
  }

  async restoreAllSessions() {
    const mongoReady = await mongoStore.init();

    const rawSessionVars = Object.entries(process.env)
      .filter(([key, val]) => /^SESSION_ID(?:S|_\d+)?$/i.test(key) && Boolean(val && val.trim().length > 20))
      .flatMap(([, val]) => (val || '').split(/[\n,;]+/))
      .map((s) => s.trim())
      .filter((s) => s.length > 20);

    for (const sessionStr of rawSessionVars) {
      try {
        await this.importSessionString(sessionStr);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.addLog(`Failed to restore SESSION_ID env var: ${msg}`);
      }
    }

    const seenPhones = new Set<string>();
    const toRestore: string[] = [];

    if (mongoReady) {
      const mongoPhones = await mongoStore.listRegisteredPhones();
      for (const phone of mongoPhones) {
        if (!this.sessions.has(phone) && !seenPhones.has(phone)) {
          seenPhones.add(phone);
          toRestore.push(phone);
        }
      }
    }

    if (fs.existsSync(SESSIONS_ROOT)) {
      const entries = fs.readdirSync(SESSIONS_ROOT, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const phone = entry.name;
        if (this.sessions.has(phone) || seenPhones.has(phone)) continue;
        const credsFile = path.join(SESSIONS_ROOT, phone, 'creds.json');
        if (fs.existsSync(credsFile)) {
          try {
            const creds = JSON.parse(fs.readFileSync(credsFile, 'utf-8')) as {
              registered?: boolean;
            };
            if (creds.registered) {
              seenPhones.add(phone);
              toRestore.push(phone);
            }
          } catch {
            if (this.tryRestoreCredsBackup(phone)) {
              seenPhones.add(phone);
              toRestore.push(phone);
            }
          }
        }
      }
    }

    // Stagger reconnects in smooth parallel batches (faster with MongoDB RAM cache, zero CPU/rate spikes)
    const batchSize = mongoReady ? 10 : 5;
    const batchDelayMs = mongoReady ? 1000 : 2000;
    for (let i = 0; i < toRestore.length; i += batchSize) {
      const batch = toRestore.slice(i, i + batchSize);
      for (const phone of batch) {
        this.addLog(`Auto-restoring deployed bot +${phone}...`);
        this.startSession(phone, 'pairing').catch(() => {});
      }
      if (i + batchSize < toRestore.length) {
        await new Promise((r) => setTimeout(r, batchDelayMs));
      }
    }
  }

  getSummary() {
    const all = this.getPublicSessions();
    const onlineCount = all.filter((s) => s.status === 'online').length;
    return {
      botName: BOT_CONFIG.botName,
      ownerNumber: BOT_CONFIG.ownerNumber,
      prefix: BOT_CONFIG.prefix,
      mode: BOT_CONFIG.mode,
      version: BOT_CONFIG.version,
      botImage: BOT_CONFIG.botImage,
      channelUrl: BOT_CONFIG.channelUrl,
      channelJid: BOT_CONFIG.channelJid,
      totalCommands: BOT_CONFIG.totalCommands,
      serverRuntime: formatRuntime(this.getServerUptimeMs()),
      serverUptimeMs: this.getServerUptimeMs(),
      onlineBots: onlineCount,
      totalSessions: all.length,
      maxSessions: MAX_SESSIONS_PER_NODE,
      storage: mongoStore.getStorageLabel(),
      mongoConnected: mongoStore.isConnected(),
    };
  }
}

export const botManager = new BotManager();
