import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import type { WASocket, WAMessage } from '@whiskeysockets/baileys';
import type { BotSessionSettings } from '../shared/botData.ts';

export interface PluginContext {
  cmd: string;
  args: string[];
  rawArgs: string;
  settings: BotSessionSettings;
  runtimeMs: number;
  senderNumber: string;
  isOwner: boolean;
  prefix: string;
  sessionPhone?: string;
  remoteJid?: string;
  sock?: WASocket;
  msg?: WAMessage;
  reply: (text: string) => Promise<void>;
  react: (emoji: string) => Promise<void>;
  log: (msg: string) => void;
}

export type PluginReturn = string | { text: string; imageUrl?: string } | void;

export interface StandalonePlugin {
  name: string;
  aliases?: string[];
  description?: string;
  category?: string;
  ownerOnly?: boolean;
  run: (ctx: PluginContext) => Promise<PluginReturn> | PluginReturn;
}

interface LoadedPluginRecord {
  file: string;
  plugin: StandalonePlugin;
}

export interface PluginSummary {
  name: string;
  aliases: string[];
  description: string;
  category: string;
  ownerOnly: boolean;
  file: string;
}

const PLUGINS_DIR = path.resolve(process.cwd(), 'plugins');

function normalizeName(raw: string): string {
  return raw.toLowerCase().replace(/^\./, '').trim();
}

function isValidPlugin(value: unknown): value is StandalonePlugin {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.name !== 'string') return false;
  const clean = normalizeName(obj.name);
  if (!/^[a-z0-9_-]{1,32}$/.test(clean)) return false;
  return typeof obj.run === 'function';
}

class PluginLoader {
  private byCommand = new Map<string, LoadedPluginRecord>();
  private records: LoadedPluginRecord[] = [];
  private watcher: fs.FSWatcher | null = null;
  private reloadTimer: ReturnType<typeof setTimeout> | null = null;
  private onLog: (msg: string) => void = () => {};
  private started = false;
  private lastError: string | null = null;

  start(onLog?: (msg: string) => void): void {
    if (onLog) this.onLog = onLog;
    if (this.started) return;
    this.started = true;

    try {
      if (!fs.existsSync(PLUGINS_DIR)) {
        fs.mkdirSync(PLUGINS_DIR, { recursive: true });
      }
    } catch {
      // ignore mkdir failure
    }

    void this.reload();

    // Hot-reload plugins/ whenever a file is added, edited, or removed — without restarting the bot
    try {
      this.watcher = fs.watch(PLUGINS_DIR, () => {
        if (this.reloadTimer) clearTimeout(this.reloadTimer);
        this.reloadTimer = setTimeout(() => {
          void this.reload();
        }, 400);
        this.reloadTimer.unref?.();
      });
    } catch {
      // filesystem watch optional
    }
  }

  stop(): void {
    if (this.reloadTimer) {
      clearTimeout(this.reloadTimer);
      this.reloadTimer = null;
    }
    if (this.watcher) {
      try {
        this.watcher.close();
      } catch {
        // ignore
      }
      this.watcher = null;
    }
  }

  async reload(): Promise<{ loaded: number; errors: string[] }> {
    const errors: string[] = [];
    const nextMap = new Map<string, LoadedPluginRecord>();
    const nextRecords: LoadedPluginRecord[] = [];

    try {
      if (!fs.existsSync(PLUGINS_DIR)) {
        fs.mkdirSync(PLUGINS_DIR, { recursive: true });
      }
      const files = fs
        .readdirSync(PLUGINS_DIR)
        .filter((f) => (f.endsWith('.mjs') || f.endsWith('.js')) && !f.startsWith('_') && !f.startsWith('.'))
        .sort();

      for (const file of files) {
        const fullPath = path.join(PLUGINS_DIR, file);
        try {
          const stat = fs.statSync(fullPath);
          if (!stat.isFile()) continue;
          const fileUrl = `${pathToFileURL(fullPath).href}?v=${stat.mtimeMs}`;
          const mod = (await import(fileUrl)) as Record<string, unknown>;
          const candidate = mod.default ?? mod.plugin ?? mod.command;
          if (!isValidPlugin(candidate)) {
            errors.push(`${file}: must export default { name, run }`);
            continue;
          }
          const primaryName = normalizeName(candidate.name);
          const record: LoadedPluginRecord = {
            file,
            plugin: {
              ...candidate,
              name: primaryName,
              aliases: Array.isArray(candidate.aliases)
                ? candidate.aliases.map((a) => normalizeName(String(a))).filter(Boolean)
                : [],
            },
          };
          nextRecords.push(record);
          nextMap.set(primaryName, record);
          for (const alias of record.plugin.aliases || []) {
            if (/^[a-z0-9_-]{1,32}$/.test(alias) && !nextMap.has(alias)) {
              nextMap.set(alias, record);
            }
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`${file}: ${msg}`);
          this.onLog(`[plugins] Failed to load ${file}: ${msg}`);
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(msg);
      this.onLog(`[plugins] Reload error: ${msg}`);
    }

    this.byCommand = nextMap;
    this.records = nextRecords;
    this.lastError = errors.length ? errors[0] : null;
    this.onLog(`[plugins] Loaded ${nextRecords.length} standalone command file(s)${errors.length ? ` (${errors.length} skipped)` : ''}`);
    return { loaded: nextRecords.length, errors };
  }

  hasPlugin(cmd: string): boolean {
    return this.byCommand.has(normalizeName(cmd));
  }

  listPlugins(): PluginSummary[] {
    return this.records.map((r) => ({
      name: r.plugin.name,
      aliases: r.plugin.aliases || [],
      description: r.plugin.description || 'Standalone plugin command',
      category: r.plugin.category || 'PLUGINS',
      ownerOnly: Boolean(r.plugin.ownerOnly),
      file: r.file,
    }));
  }

  getLastError(): string | null {
    return this.lastError;
  }

  async executeLive(
    cmd: string,
    ctx: PluginContext
  ): Promise<{ handled: boolean; reply?: PluginReturn }> {
    const rec = this.byCommand.get(normalizeName(cmd));
    if (!rec) return { handled: false };

    if (rec.plugin.ownerOnly && !ctx.isOwner) {
      await ctx.reply(`🔒 *Owner Only:* Only the bot owner can run *${ctx.prefix}${rec.plugin.name}*.`);
      return { handled: true };
    }

    try {
      const result = await rec.plugin.run(ctx);
      if (typeof result === 'string' && result.trim()) {
        await ctx.reply(result);
      } else if (result && typeof result === 'object' && 'text' in result && result.text) {
        await ctx.reply(result.text);
      }
      return { handled: true, reply: result };
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.onLog(`[plugins] Runtime error in ${rec.file} (.${cmd}): ${errMsg}`);
      await ctx.reply(`⚠️ Plugin *${ctx.prefix}${rec.plugin.name}* error: ${errMsg.slice(0, 160)}`);
      return { handled: true };
    }
  }
}

export const pluginLoader = new PluginLoader();
