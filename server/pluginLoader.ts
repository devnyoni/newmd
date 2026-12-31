import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import type { WASocket, WAMessage } from '@whiskeysockets/baileys';
import { syncPluginCommandsByCategory, type BotSessionSettings } from '../shared/botData.ts';

const requireFromHere = createRequire(import.meta.url);

export interface PluginContext {
  cmd: string;
  args: string[];
  rawArgs: string;
  settings: BotSessionSettings;
  runtimeMs: number;
  senderNumber: string;
  isOwner: boolean;
  isGroup: boolean;
  prefix: string;
  sessionPhone?: string;
  remoteJid?: string;
  sock?: WASocket;
  msg?: WAMessage;
  reply: (text: string) => Promise<void>;
  sendImage?: (image: string | Buffer, caption?: string) => Promise<void>;
  sendVideo?: (video: string | Buffer, caption?: string) => Promise<void>;
  sendAudio?: (audio: string | Buffer, ptt?: boolean) => Promise<void>;
  react: (emoji: string) => Promise<void>;
  onSentMessage?: (id?: string | null) => void;
  log: (msg: string) => void;
}

export type PluginReturn =
  | string
  | {
      text?: string;
      imageUrl?: string;
      imageBuffer?: Buffer;
      videoUrl?: string;
      audioUrl?: string;
    }
  | void;

export type PluginRunFn = (ctx: PluginContext) => Promise<PluginReturn> | PluginReturn;

export interface StandalonePlugin {
  name: string;
  aliases?: string[];
  description?: string;
  category?: string;
  ownerOnly?: boolean;
  run: PluginRunFn;
}

export interface CategoryPackExport {
  category: string;
  isCategoryPack?: boolean;
  description?: string;
  commands:
    | Array<string | StandalonePlugin>
    | Record<string, PluginRunFn | Omit<StandalonePlugin, 'name'>>;
  handlers?: Record<string, PluginRunFn | Omit<StandalonePlugin, 'name'>>;
}

type HandlerFunctionPlugin = ((
  m: Record<string, unknown>,
  extra: Record<string, unknown>
) => Promise<unknown> | unknown) & {
  command?: RegExp | string | string[];
  tags?: string[] | string;
  category?: string;
  help?: string[] | string;
  description?: string;
  owner?: boolean;
  ownerOnly?: boolean;
  rowner?: boolean;
  name?: string;
};

interface LoadedPluginRecord {
  file: string;
  plugin: StandalonePlugin;
}

interface LoadedCategoryPack {
  file: string;
  category: string;
  commandCount: number;
  customHandlersCount: number;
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

function normalizeCategory(raw?: string, fallback = 'PLUGINS'): string {
  const cleaned = (raw || fallback).trim().toUpperCase().replace(/[^A-Z0-9_ -]/g, '');
  return cleaned || fallback;
}

function isValidCommandName(name: string): boolean {
  return /^[a-z0-9_-]{1,32}$/.test(name);
}

function extractNamesFromRegex(rx: RegExp): string[] {
  let src = rx.source.trim();
  if (src.startsWith('^')) src = src.slice(1);
  if (src.endsWith('$')) src = src.slice(0, -1);
  if (src.startsWith('(') && src.endsWith(')')) {
    const inner = src.slice(1, -1);
    if (!inner.includes('(') && !inner.includes(')')) {
      src = inner.startsWith('?:') ? inner.slice(2) : inner;
    }
  }
  return src
    .split('|')
    .map((part) => normalizeName(part.replace(/^\?:|\\|\?$/g, '')))
    .filter(isValidCommandName);
}

function extractHandlerCommandNames(fn: HandlerFunctionPlugin, relPath: string): string[] {
  const names: string[] = [];
  if (fn.command instanceof RegExp) {
    names.push(...extractNamesFromRegex(fn.command));
  } else if (Array.isArray(fn.command)) {
    for (const c of fn.command) {
      const clean = normalizeName(String(c));
      if (isValidCommandName(clean)) names.push(clean);
    }
  } else if (typeof fn.command === 'string') {
    for (const part of fn.command.split(/[|,\s]+/)) {
      const clean = normalizeName(part);
      if (isValidCommandName(clean)) names.push(clean);
    }
  }

  if (names.length === 0 && typeof fn.name === 'string' && fn.name !== 'handler') {
    const clean = normalizeName(fn.name);
    if (isValidCommandName(clean)) names.push(clean);
  }

  if (names.length === 0 && Array.isArray(fn.help) && fn.help[0]) {
    const firstWord = normalizeName(String(fn.help[0]).split(/\s+/)[0] || '');
    if (isValidCommandName(firstWord)) names.push(firstWord);
  }

  if (names.length === 0) {
    const base = normalizeName(path.basename(relPath, path.extname(relPath)));
    if (isValidCommandName(base)) names.push(base);
  }

  return Array.from(new Set(names));
}

function extractQuotedTextFromWAMessage(msg?: WAMessage): {
  text: string;
  sender?: string;
  message?: unknown;
} | null {
  const m = msg?.message as Record<string, Record<string, unknown>> | undefined;
  if (!m) return null;
  const ctx =
    (m.extendedTextMessage?.contextInfo as Record<string, unknown> | undefined) ||
    (m.imageMessage?.contextInfo as Record<string, unknown> | undefined) ||
    (m.videoMessage?.contextInfo as Record<string, unknown> | undefined) ||
    (m.documentMessage?.contextInfo as Record<string, unknown> | undefined);
  const quotedMsg = ctx?.quotedMessage as Record<string, Record<string, unknown>> | undefined;
  if (!quotedMsg) return null;
  const qText =
    (typeof quotedMsg.conversation === 'string' ? quotedMsg.conversation : '') ||
    (typeof quotedMsg.extendedTextMessage?.text === 'string'
      ? quotedMsg.extendedTextMessage.text
      : '') ||
    (typeof quotedMsg.imageMessage?.caption === 'string' ? quotedMsg.imageMessage.caption : '') ||
    (typeof quotedMsg.videoMessage?.caption === 'string' ? quotedMsg.videoMessage.caption : '') ||
    '';
  return {
    text: qText,
    sender: typeof ctx?.participant === 'string' ? ctx.participant : undefined,
    message: quotedMsg,
  };
}

function adaptHandlerFunction(
  fn: HandlerFunctionPlugin,
  relPath: string,
  folderCategory?: string
): StandalonePlugin | null {
  const cmdNames = extractHandlerCommandNames(fn, relPath);
  if (cmdNames.length === 0) return null;

  const firstTag = Array.isArray(fn.tags)
    ? fn.tags.find((t) => typeof t === 'string' && t.trim().length > 0)
    : typeof fn.tags === 'string'
    ? fn.tags
    : undefined;
  const category = normalizeCategory(fn.category || firstTag || folderCategory, 'PLUGINS');
  const desc =
    fn.description ||
    (Array.isArray(fn.help) ? fn.help.join(' | ') : typeof fn.help === 'string' ? fn.help : '') ||
    `Plugin from ${relPath}`;

  return {
    name: cmdNames[0],
    aliases: cmdNames.slice(1),
    category,
    description: desc,
    ownerOnly: Boolean(fn.ownerOnly ?? fn.owner ?? fn.rowner),
    run: async (ctx: PluginContext): Promise<PluginReturn> => {
      const chatId = ctx.remoteJid || 'simulator@s.whatsapp.net';
      const senderJid =
        ctx.msg?.key?.participant ||
        (ctx.senderNumber ? `${ctx.senderNumber}@s.whatsapp.net` : '0@s.whatsapp.net');
      const quoted = extractQuotedTextFromWAMessage(ctx.msg);

      const mObj: Record<string, unknown> = {
        chat: chatId,
        from: chatId,
        sender: senderJid,
        fromMe: Boolean(ctx.msg?.key?.fromMe),
        isGroup: ctx.isGroup,
        text: ctx.rawArgs,
        key: ctx.msg?.key,
        message: ctx.msg?.message,
        quoted,
        reply: (txt: string) => ctx.reply(String(txt)),
        react: (emoji: string) => ctx.react(String(emoji)),
      };

      const connProxy = ctx.sock
        ? new Proxy(ctx.sock, {
            get(target, prop, receiver) {
              if (prop === 'sendMessage') {
                return async (
                  jid: string,
                  content: Parameters<WASocket['sendMessage']>[1],
                  options?: Parameters<WASocket['sendMessage']>[2]
                ) => {
                  const sent = await target.sendMessage(jid, content, options);
                  ctx.onSentMessage?.(sent?.key?.id);
                  return sent;
                };
              }
              if (prop === 'relayMessage') {
                return async (
                  jid: string,
                  message: Parameters<WASocket['relayMessage']>[1],
                  options: Parameters<WASocket['relayMessage']>[2]
                ) => {
                  const msgId = await target.relayMessage(jid, message, options);
                  if (typeof msgId === 'string') {
                    ctx.onSentMessage?.(msgId);
                  }
                  return msgId;
                };
              }
              return Reflect.get(target, prop, receiver);
            },
          })
        : {
            sendMessage: async (
              _jid: string,
              content: Record<string, unknown>
            ) => {
              if (typeof content?.text === 'string') {
                await ctx.reply(content.text);
              } else if (content?.image && ctx.sendImage) {
                const img = content.image as string | Buffer | { url?: string };
                const src = typeof img === 'object' && img && 'url' in img ? img.url || '' : img;
                if (src) await ctx.sendImage(src as string | Buffer, String(content.caption || ''));
              } else if (content?.video && ctx.sendVideo) {
                const vid = content.video as string | Buffer | { url?: string };
                const src = typeof vid === 'object' && vid && 'url' in vid ? vid.url || '' : vid;
                if (src) await ctx.sendVideo(src as string | Buffer, String(content.caption || ''));
              } else if (content?.audio && ctx.sendAudio) {
                const aud = content.audio as string | Buffer | { url?: string };
                const src = typeof aud === 'object' && aud && 'url' in aud ? aud.url || '' : aud;
                if (src) await ctx.sendAudio(src as string | Buffer, Boolean(content.ptt));
              }
              return { key: { id: 'sim-msg' } };
            },
          };

      const out = await fn(mObj, {
        conn: connProxy,
        sock: connProxy,
        from: chatId,
        sender: senderJid,
        quoted,
        text: ctx.rawArgs,
        args: ctx.args,
        usedPrefix: ctx.prefix,
        prefix: ctx.prefix,
        command: ctx.cmd,
        isGroup: ctx.isGroup,
        isOwner: ctx.isOwner,
        isAdmin: ctx.isOwner,
        settings: ctx.settings,
        reply: (txt: string) => ctx.reply(String(txt)),
        react: (emoji: string) => ctx.react(String(emoji)),
      });

      if (typeof out === 'string' && out.trim()) return out;
      if (out && typeof out === 'object' && 'text' in out) return out as PluginReturn;
      return undefined;
    },
  };
}

function isValidSinglePlugin(value: unknown): value is StandalonePlugin {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.name !== 'string') return false;
  if (!isValidCommandName(normalizeName(obj.name))) return false;
  return typeof obj.run === 'function';
}

function isCategoryPack(value: unknown): value is CategoryPackExport {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.category === 'string' &&
    (Array.isArray(obj.commands) || (Boolean(obj.commands) && typeof obj.commands === 'object'))
  );
}

class PluginLoader {
  private byCommand = new Map<string, LoadedPluginRecord>();
  private records: LoadedPluginRecord[] = [];
  private categoryPacks: LoadedCategoryPack[] = [];
  private watchers: fs.FSWatcher[] = [];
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
    this.attachWatchers();
  }

  private attachWatchers(): void {
    this.clearWatchers();
    const triggerReload = () => {
      if (this.reloadTimer) clearTimeout(this.reloadTimer);
      this.reloadTimer = setTimeout(() => {
        void this.reload();
      }, 400);
      this.reloadTimer.unref?.();
    };

    try {
      if (!fs.existsSync(PLUGINS_DIR)) return;
      this.watchers.push(fs.watch(PLUGINS_DIR, triggerReload));
      for (const entry of fs.readdirSync(PLUGINS_DIR, { withFileTypes: true })) {
        if (entry.isDirectory() && !entry.name.startsWith('.') && !entry.name.startsWith('_')) {
          try {
            this.watchers.push(fs.watch(path.join(PLUGINS_DIR, entry.name), triggerReload));
          } catch {
            // ignore subfolder watch error
          }
        }
      }
    } catch {
      // filesystem watch optional
    }
  }

  private clearWatchers(): void {
    for (const w of this.watchers) {
      try {
        w.close();
      } catch {
        // ignore
      }
    }
    this.watchers = [];
  }

  stop(): void {
    if (this.reloadTimer) {
      clearTimeout(this.reloadTimer);
      this.reloadTimer = null;
    }
    this.clearWatchers();
  }

  private collectPluginFiles(): Array<{ relPath: string; fullPath: string; folderCategory?: string }> {
    const out: Array<{ relPath: string; fullPath: string; folderCategory?: string }> = [];
    if (!fs.existsSync(PLUGINS_DIR)) return out;

    const entries = fs.readdirSync(PLUGINS_DIR, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
      const full = path.join(PLUGINS_DIR, entry.name);
      if (entry.isFile() && (entry.name.endsWith('.mjs') || entry.name.endsWith('.js'))) {
        out.push({ relPath: entry.name, fullPath: full });
      } else if (entry.isDirectory()) {
        const subEntries = fs.readdirSync(full, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
        for (const sub of subEntries) {
          if (sub.name.startsWith('.') || sub.name.startsWith('_')) continue;
          if (sub.isFile() && (sub.name.endsWith('.mjs') || sub.name.endsWith('.js'))) {
            out.push({
              relPath: `${entry.name}/${sub.name}`,
              fullPath: path.join(full, sub.name),
              folderCategory: entry.name.toUpperCase(),
            });
          }
        }
      }
    }
    return out;
  }

  private async importPluginModule(fullPath: string, mtimeMs: number): Promise<Record<string, unknown>> {
    const fileUrl = `${pathToFileURL(fullPath).href}?v=${mtimeMs}`;
    try {
      return (await import(fileUrl)) as Record<string, unknown>;
    } catch (esmErr: unknown) {
      const msg = esmErr instanceof Error ? esmErr.message : String(esmErr);
      if (
        fullPath.endsWith('.js') &&
        /module is not defined|exports is not defined|require is not defined|CommonJS/i.test(msg)
      ) {
        const resolved = requireFromHere.resolve(fullPath);
        delete requireFromHere.cache[resolved];
        const loaded = requireFromHere(resolved);
        return loaded && typeof loaded === 'object' ? { default: loaded, ...(loaded as Record<string, unknown>) } : { default: loaded };
      }
      throw esmErr;
    }
  }

  async reload(): Promise<{ loaded: number; totalMenuCommands: number; errors: string[] }> {
    const errors: string[] = [];
    const nextMap = new Map<string, LoadedPluginRecord>();
    const nextRecords: LoadedPluginRecord[] = [];
    const nextPacks: LoadedCategoryPack[] = [];
    const menuEntries: Array<{ name: string; category: string }> = [];
    let hasCategoryPackFiles = false;

    const registerExecutable = (file: string, rawPlugin: StandalonePlugin) => {
      const primaryName = normalizeName(rawPlugin.name);
      if (!isValidCommandName(primaryName)) return;
      const category = normalizeCategory(rawPlugin.category, 'PLUGINS');
      const record: LoadedPluginRecord = {
        file,
        plugin: {
          ...rawPlugin,
          name: primaryName,
          category,
          aliases: Array.isArray(rawPlugin.aliases)
            ? rawPlugin.aliases.map((a) => normalizeName(String(a))).filter(isValidCommandName)
            : [],
        },
      };
      nextRecords.push(record);
      nextMap.set(primaryName, record);
      menuEntries.push({ name: primaryName, category });

      for (const alias of record.plugin.aliases || []) {
        if (!nextMap.has(alias)) {
          nextMap.set(alias, record);
        }
      }
    };

    try {
      if (!fs.existsSync(PLUGINS_DIR)) {
        fs.mkdirSync(PLUGINS_DIR, { recursive: true });
      }
      const files = this.collectPluginFiles();

      for (const { relPath, fullPath, folderCategory } of files) {
        try {
          const stat = fs.statSync(fullPath);
          if (!stat.isFile()) continue;
          const mod = await this.importPluginModule(fullPath, stat.mtimeMs);
          const candidate = mod.default ?? mod.plugin ?? mod.command ?? mod.handler;

          if (isValidSinglePlugin(candidate)) {
            registerExecutable(relPath, {
              ...candidate,
              category: candidate.category || folderCategory || 'PLUGINS',
            });
            continue;
          }

          if (typeof candidate === 'function') {
            const adapted = adaptHandlerFunction(
              candidate as HandlerFunctionPlugin,
              relPath,
              folderCategory
            );
            if (adapted) {
              registerExecutable(relPath, adapted);
              continue;
            }
          }

          if (isCategoryPack(candidate)) {
            const packCategory = normalizeCategory(candidate.category, folderCategory || 'PLUGINS');
            if (candidate.isCategoryPack) hasCategoryPackFiles = true;
            let packCmdCount = 0;
            let packCustomHandlers = 0;

            const handlersObj =
              candidate.handlers && typeof candidate.handlers === 'object' ? candidate.handlers : {};

            const attachHandler = (cmdName: string, entryVal: PluginRunFn | Omit<StandalonePlugin, 'name'>) => {
              const clean = normalizeName(cmdName);
              if (!isValidCommandName(clean)) return;
              if (typeof entryVal === 'function') {
                registerExecutable(relPath, {
                  name: clean,
                  category: packCategory,
                  description: candidate.description || `${packCategory} command`,
                  run: entryVal,
                });
                packCustomHandlers += 1;
              } else if (entryVal && typeof entryVal === 'object' && typeof entryVal.run === 'function') {
                registerExecutable(relPath, {
                  ...entryVal,
                  name: clean,
                  category: entryVal.category || packCategory,
                });
                packCustomHandlers += 1;
              }
            };

            if (Array.isArray(candidate.commands)) {
              for (const item of candidate.commands) {
                if (typeof item === 'string') {
                  const clean = normalizeName(item);
                  if (!isValidCommandName(clean)) continue;
                  packCmdCount += 1;
                  const handlerOverride = handlersObj[clean];
                  if (handlerOverride) {
                    attachHandler(clean, handlerOverride);
                  } else {
                    menuEntries.push({ name: clean, category: packCategory });
                  }
                } else if (isValidSinglePlugin(item)) {
                  packCmdCount += 1;
                  registerExecutable(relPath, {
                    ...item,
                    category: item.category || packCategory,
                  });
                }
              }
            } else if (candidate.commands && typeof candidate.commands === 'object') {
              for (const [key, val] of Object.entries(candidate.commands)) {
                packCmdCount += 1;
                attachHandler(key, val);
              }
            }

            for (const [key, val] of Object.entries(handlersObj)) {
              const clean = normalizeName(key);
              if (isValidCommandName(clean) && !nextMap.has(clean)) {
                packCmdCount += 1;
                attachHandler(clean, val);
              }
            }

            nextPacks.push({
              file: relPath,
              category: packCategory,
              commandCount: packCmdCount,
              customHandlersCount: packCustomHandlers,
            });
            continue;
          }

          errors.push(`${relPath}: must export { name, run }, handler(m, ctx), or { category, commands }`);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`${relPath}: ${msg}`);
          this.onLog(`[plugins] Failed to load ${relPath}: ${msg}`);
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(msg);
      this.onLog(`[plugins] Reload error: ${msg}`);
    }

    this.byCommand = nextMap;
    this.records = nextRecords;
    this.categoryPacks = nextPacks;
    this.lastError = errors.length ? errors[0] : null;

    const totalMenuCommands = syncPluginCommandsByCategory(menuEntries, hasCategoryPackFiles);
    this.onLog(
      `[plugins] Loaded ${nextRecords.length} executable plugin(s) & ${nextPacks.length} category pack(s) — ${totalMenuCommands} menu commands${errors.length ? ` (${errors.length} skipped)` : ''}`
    );
    return { loaded: nextRecords.length, totalMenuCommands, errors };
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

  listCategoryPacks(): LoadedCategoryPack[] {
    return [...this.categoryPacks];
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
      } else if (result && typeof result === 'object') {
        if (result.imageBuffer && ctx.sendImage) {
          await ctx.sendImage(result.imageBuffer, result.text);
        } else if (result.imageUrl && ctx.sendImage) {
          await ctx.sendImage(result.imageUrl, result.text);
        } else if (result.videoUrl && ctx.sendVideo) {
          await ctx.sendVideo(result.videoUrl, result.text);
        } else if (result.audioUrl && ctx.sendAudio) {
          await ctx.sendAudio(result.audioUrl);
        } else if (result.text) {
          await ctx.reply(result.text);
        }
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
