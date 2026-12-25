import fs from 'fs';
import path from 'path';
import {
  BOT_CONFIG,
  type BotSessionSettings,
  formatRuntime,
  syncCustomCommandNames,
} from '../shared/botData.ts';

export interface DynamicCommandDef {
  name: string;
  description?: string;
  reply: string;
  replies?: string[];
  imageUrl?: string;
  videoUrl?: string;
  audioUrl?: string;
  addedAt?: string;
  source?: 'local' | 'remote';
}

interface DynamicCommandFile {
  version: string;
  updatedAt: string;
  commands: DynamicCommandDef[];
}

export interface AutoUpdateStatus {
  version: string;
  customCount: number;
  totalCommands: number;
  remoteUrlConfigured: boolean;
  lastCheckedAt: string | null;
  lastUpdatedAt: string | null;
  watching: boolean;
  lastResult: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const COMMANDS_FILE = path.join(DATA_DIR, 'custom-commands.json');
const REMOTE_POLL_MS = 5 * 60_000;

function atomicWriteJson(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf-8');
  fs.renameSync(tmp, filePath);
}

function normalizeCmdName(raw: string): string {
  return raw.toLowerCase().replace(/^\./, '').trim();
}

function isValidCmdDef(entry: unknown): entry is DynamicCommandDef {
  if (!entry || typeof entry !== 'object') return false;
  const obj = entry as Record<string, unknown>;
  if (typeof obj.name !== 'string') return false;
  const cleanName = normalizeCmdName(obj.name);
  if (!/^[a-z0-9_]{1,28}$/.test(cleanName)) return false;
  const hasReply =
    (typeof obj.reply === 'string' && obj.reply.trim().length > 0) ||
    (Array.isArray(obj.replies) && obj.replies.some((r) => typeof r === 'string' && r.trim().length > 0));
  return hasReply;
}

function safeMediaUrl(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  return /^https?:\/\/\S+$/i.test(trimmed) ? trimmed : undefined;
}

class AutoUpdateManager {
  private commands = new Map<string, DynamicCommandDef>();
  private version = '1.0.0';
  private lastCheckedAt: string | null = null;
  private lastUpdatedAt: string | null = null;
  private lastResult = 'Initialized';
  private watcher: fs.FSWatcher | null = null;
  private watchDebounce: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private onLog: (msg: string) => void = () => {};
  private started = false;

  start(onLog?: (msg: string) => void): void {
    if (onLog) this.onLog = onLog;
    if (this.started) return;
    this.started = true;

    this.ensureFileExists();
    this.loadLocalFile(false);
    this.startWatcher();

    // Periodically check remote command manifest if UPDATE_MANIFEST_URL is set
    if (process.env.UPDATE_MANIFEST_URL) {
      void this.checkRemoteManifest(process.env.UPDATE_MANIFEST_URL);
      this.pollTimer = setInterval(() => {
        const url = process.env.UPDATE_MANIFEST_URL;
        if (url) {
          void this.checkRemoteManifest(url);
        }
      }, REMOTE_POLL_MS);
      if (this.pollTimer.unref) this.pollTimer.unref();
    }
  }

  stop(): void {
    if (this.watchDebounce) {
      clearTimeout(this.watchDebounce);
      this.watchDebounce = null;
    }
    if (this.watcher) {
      try {
        this.watcher.close();
      } catch {
        // ignore
      }
      this.watcher = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.started = false;
  }

  private ensureFileExists(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      if (!fs.existsSync(COMMANDS_FILE)) {
        const initial: DynamicCommandFile = {
          version: '1.0.0',
          updatedAt: new Date().toISOString(),
          commands: [],
        };
        atomicWriteJson(COMMANDS_FILE, initial);
      }
    } catch {
      // ignore filesystem init errors
    }
  }

  private startWatcher(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      this.watcher = fs.watch(DATA_DIR, (_eventType, filename) => {
        if (!filename || filename === 'custom-commands.json') {
          if (this.watchDebounce) clearTimeout(this.watchDebounce);
          this.watchDebounce = setTimeout(() => {
            this.loadLocalFile(true);
          }, 250);
        }
      });
    } catch {
      this.watcher = null;
    }
  }

  private persistLocalFile(): void {
    const localCommands = [...this.commands.values()].filter((c) => c.source !== 'remote');
    const allCommands = [...this.commands.values()];
    const payload: DynamicCommandFile = {
      version: this.version,
      updatedAt: new Date().toISOString(),
      commands: allCommands.length ? allCommands : localCommands,
    };
    atomicWriteJson(COMMANDS_FILE, payload);
  }

  loadLocalFile(announce = true): number {
    try {
      if (!fs.existsSync(COMMANDS_FILE)) return this.commands.size;
      const raw = fs.readFileSync(COMMANDS_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DynamicCommandFile>;
      const list = Array.isArray(parsed.commands) ? parsed.commands : [];
      const next = new Map<string, DynamicCommandDef>();

      // Preserve previously synced remote commands if not overwritten locally
      for (const [k, v] of this.commands.entries()) {
        if (v.source === 'remote') next.set(k, v);
      }

      for (const item of list) {
        if (!isValidCmdDef(item)) continue;
        const name = normalizeCmdName(item.name);
        next.set(name, {
          name,
          description: typeof item.description === 'string' ? item.description.trim() : undefined,
          reply: typeof item.reply === 'string' ? item.reply : '',
          replies: Array.isArray(item.replies)
            ? item.replies.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
            : undefined,
          imageUrl: safeMediaUrl(item.imageUrl),
          videoUrl: safeMediaUrl(item.videoUrl),
          audioUrl: safeMediaUrl(item.audioUrl),
          addedAt: typeof item.addedAt === 'string' ? item.addedAt : new Date().toISOString(),
          source: item.source === 'remote' ? 'remote' : 'local',
        });
      }

      this.commands = next;
      if (typeof parsed.version === 'string' && parsed.version.trim()) {
        this.version = parsed.version.trim();
      }
      const total = syncCustomCommandNames([...this.commands.keys()]);
      this.lastUpdatedAt = new Date().toISOString();
      this.lastResult = `Loaded ${this.commands.size} custom command(s) — total ${total}`;
      if (announce) {
        this.onLog(`[AutoUpdate] Hot-reloaded ${this.commands.size} custom command(s) live (no redeploy needed).`);
      }
      return this.commands.size;
    } catch (err: unknown) {
      this.lastResult = `Reload error: ${err instanceof Error ? err.message : String(err)}`;
      return this.commands.size;
    }
  }

  async checkRemoteManifest(manifestUrl: string): Promise<{ added: number; updated: number; ok: boolean; message: string }> {
    this.lastCheckedAt = new Date().toISOString();
    if (!/^https?:\/\/\S+$/i.test(manifestUrl.trim())) {
      const msg = 'Invalid manifest URL (must start with http:// or https://).';
      this.lastResult = msg;
      return { added: 0, updated: 0, ok: false, message: msg };
    }

    try {
      const res = await fetch(manifestUrl.trim(), {
        headers: { 'User-Agent': 'XERO-MD-AutoUpdater/7.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        const msg = `Remote manifest returned HTTP ${res.status}`;
        this.lastResult = msg;
        return { added: 0, updated: 0, ok: false, message: msg };
      }

      const data = (await res.json()) as {
        version?: string;
        commands?: unknown[];
      };
      const items = Array.isArray(data.commands) ? data.commands : [];
      let added = 0;
      let updated = 0;

      for (const item of items) {
        if (!isValidCmdDef(item)) continue;
        const name = normalizeCmdName(item.name);
        const existed = this.commands.has(name);
        this.commands.set(name, {
          name,
          description: typeof item.description === 'string' ? item.description.trim() : undefined,
          reply: typeof item.reply === 'string' ? item.reply : '',
          replies: Array.isArray(item.replies)
            ? item.replies.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
            : undefined,
          imageUrl: safeMediaUrl(item.imageUrl),
          videoUrl: safeMediaUrl(item.videoUrl),
          audioUrl: safeMediaUrl(item.audioUrl),
          addedAt: new Date().toISOString(),
          source: 'remote',
        });
        if (existed) updated += 1;
        else added += 1;
      }

      if (typeof data.version === 'string' && data.version.trim()) {
        this.version = data.version.trim();
      }

      syncCustomCommandNames([...this.commands.keys()]);
      this.persistLocalFile();
      this.lastUpdatedAt = new Date().toISOString();
      const msg = `Synced v${this.version}: +${added} new, ${updated} updated (total ${BOT_CONFIG.totalCommands}).`;
      this.lastResult = msg;
      if (added > 0 || updated > 0) {
        this.onLog(`[AutoUpdate] ${msg}`);
      }
      return { added, updated, ok: true, message: msg };
    } catch (err: unknown) {
      const msg = `Remote sync failed: ${err instanceof Error ? err.message : String(err)}`;
      this.lastResult = msg;
      return { added: 0, updated: 0, ok: false, message: msg };
    }
  }

  async runUpdate(customUrl?: string): Promise<AutoUpdateStatus & { message: string }> {
    this.loadLocalFile(false);
    this.lastCheckedAt = new Date().toISOString();
    const url = customUrl?.trim() || process.env.UPDATE_MANIFEST_URL?.trim();
    if (url) {
      const remote = await this.checkRemoteManifest(url);
      return { ...this.getStatus(), message: remote.message };
    }
    const msg = `Local hot-reload complete — ${this.commands.size} custom command(s) active, ${BOT_CONFIG.totalCommands} total commands. Zero downtime!`;
    this.lastResult = msg;
    this.onLog(`[AutoUpdate] ${msg}`);
    return { ...this.getStatus(), message: msg };
  }

  addCommand(def: {
    name: string;
    reply: string;
    description?: string;
    imageUrl?: string;
    videoUrl?: string;
    audioUrl?: string;
  }): { ok: boolean; name?: string; totalCommands?: number; error?: string } {
    const cleanName = normalizeCmdName(def.name);
    if (!/^[a-z0-9_]{1,28}$/.test(cleanName)) {
      return { ok: false, error: 'Command name must use only letters, numbers, or _ (max 28 chars).' };
    }
    const reply = def.reply.trim();
    if (!reply) {
      return { ok: false, error: 'Reply text cannot be empty.' };
    }
    this.commands.set(cleanName, {
      name: cleanName,
      reply,
      description: def.description?.trim(),
      imageUrl: safeMediaUrl(def.imageUrl),
      videoUrl: safeMediaUrl(def.videoUrl),
      audioUrl: safeMediaUrl(def.audioUrl),
      addedAt: new Date().toISOString(),
      source: 'local',
    });
    const total = syncCustomCommandNames([...this.commands.keys()]);
    this.persistLocalFile();
    this.lastUpdatedAt = new Date().toISOString();
    this.lastResult = `Added .${cleanName} live (total ${total})`;
    this.onLog(`[AutoUpdate] Added live command .${cleanName} across all active bots.`);
    return { ok: true, name: cleanName, totalCommands: total };
  }

  removeCommand(rawName: string): { ok: boolean; totalCommands: number } {
    const cleanName = normalizeCmdName(rawName);
    const deleted = this.commands.delete(cleanName);
    const total = syncCustomCommandNames([...this.commands.keys()]);
    if (deleted) {
      this.persistLocalFile();
      this.lastUpdatedAt = new Date().toISOString();
      this.lastResult = `Removed .${cleanName} live (total ${total})`;
      this.onLog(`[AutoUpdate] Removed live command .${cleanName}.`);
    }
    return { ok: deleted, totalCommands: total };
  }

  listCommands(): DynamicCommandDef[] {
    return [...this.commands.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  getStatus(): AutoUpdateStatus {
    return {
      version: this.version,
      customCount: this.commands.size,
      totalCommands: BOT_CONFIG.totalCommands,
      remoteUrlConfigured: Boolean(process.env.UPDATE_MANIFEST_URL),
      lastCheckedAt: this.lastCheckedAt,
      lastUpdatedAt: this.lastUpdatedAt,
      watching: Boolean(this.watcher),
      lastResult: this.lastResult,
    };
  }

  executeCommand(params: {
    cmd: string;
    rawArgs: string;
    settings: BotSessionSettings;
    runtimeMs: number;
    senderNumber?: string;
  }): { text: string; imageUrl?: string; videoUrl?: string; audioUrl?: string } | null {
    const def = this.commands.get(normalizeCmdName(params.cmd));
    if (!def) return null;

    const pool = def.replies && def.replies.length > 0 ? def.replies : [def.reply];
    const chosen = pool[Math.floor(Math.random() * pool.length)] || '';
    const nowTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Dar_es_Salaam',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date());

    const rendered = chosen
      .replace(/\{user\}/gi, params.senderNumber ? `+${params.senderNumber}` : 'User')
      .replace(/\{bot\}/gi, params.settings.botName)
      .replace(/\{owner\}/gi, `+${params.settings.ownerNumber}`)
      .replace(/\{prefix\}/gi, params.settings.prefix)
      .replace(/\{args\}/gi, params.rawArgs || '')
      .replace(/\{time\}/gi, nowTime)
      .replace(/\{runtime\}/gi, formatRuntime(params.runtimeMs));

    return {
      text: rendered,
      imageUrl: def.imageUrl,
      videoUrl: def.videoUrl,
      audioUrl: def.audioUrl,
    };
  }
}

export const autoUpdater = new AutoUpdateManager();
