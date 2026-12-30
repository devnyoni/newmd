import fs from 'fs';
import path from 'path';
import {
  BOT_CONFIG,
  type BotSessionSettings,
  formatRuntime,
  syncCustomCommandNames,
} from '../shared/botData.ts';
import { pluginLoader } from './pluginLoader.ts';

export const DEFAULT_GITHUB_UPDATE_REPO = 'https://github.com/devnyoni/newmd';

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

export interface GitHubSyncResult {
  ok: boolean;
  repo: string;
  branch: string;
  commitSha: string;
  commitMessage: string;
  addedPlugins: string[];
  updatedPlugins: string[];
  unchangedPlugins: number;
  remoteCustomAdded: number;
  remoteCustomUpdated: number;
  loadedPlugins: number;
  totalCommands: number;
  message: string;
}

export interface AutoUpdateStatus {
  version: string;
  customCount: number;
  pluginCount: number;
  totalCommands: number;
  githubRepo: string;
  lastCommitSha: string | null;
  lastCommitMessage: string | null;
  remoteUrlConfigured: boolean;
  lastCheckedAt: string | null;
  lastUpdatedAt: string | null;
  watching: boolean;
  lastResult: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PLUGINS_DIR = path.resolve(process.cwd(), 'plugins');
const COMMANDS_FILE = path.join(DATA_DIR, 'custom-commands.json');
const REMOTE_POLL_MS = 5 * 60_000;

function atomicWriteFileSync(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  fs.writeFileSync(tmp, content, 'utf-8');
  fs.renameSync(tmp, filePath);
}

function atomicWriteJson(filePath: string, payload: unknown): void {
  atomicWriteFileSync(filePath, JSON.stringify(payload, null, 2));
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

function parseGitHubRepoSpec(rawInput?: string): { owner: string; repo: string; branch?: string } | null {
  const input = (rawInput || process.env.GITHUB_UPDATE_REPO || DEFAULT_GITHUB_UPDATE_REPO).trim();
  if (!input) return null;

  const fullUrlMatch = input.match(
    /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/tree\/([^/#?\s]+))?(?:[#?].*)?\/?$/i
  );
  if (fullUrlMatch) {
    return {
      owner: fullUrlMatch[1],
      repo: fullUrlMatch[2],
      branch: fullUrlMatch[3],
    };
  }

  const slugMatch = input.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:#([^/\s]+))?$/);
  if (slugMatch) {
    return {
      owner: slugMatch[1],
      repo: slugMatch[2],
      branch: slugMatch[3],
    };
  }

  return null;
}

class AutoUpdateManager {
  private commands = new Map<string, DynamicCommandDef>();
  private version = '1.0.0';
  private githubRepo = DEFAULT_GITHUB_UPDATE_REPO;
  private lastCommitSha: string | null = null;
  private lastCommitMessage: string | null = null;
  private lastCheckedAt: string | null = null;
  private lastUpdatedAt: string | null = null;
  private lastResult = 'Initialized';
  private watcher: fs.FSWatcher | null = null;
  private watchDebounce: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private onLog: (msg: string) => void = () => {};
  private started = false;
  private activeGitHubSync: Promise<GitHubSyncResult> | null = null;

  start(onLog?: (msg: string) => void): void {
    if (onLog) this.onLog = onLog;
    if (process.env.GITHUB_UPDATE_REPO?.trim()) {
      this.githubRepo = process.env.GITHUB_UPDATE_REPO.trim();
    }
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

  private mergeRemoteCommandItems(items: unknown[], remoteVersion?: string): { added: number; updated: number } {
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

    if (typeof remoteVersion === 'string' && remoteVersion.trim()) {
      this.version = remoteVersion.trim();
    }

    syncCustomCommandNames([...this.commands.keys()]);
    this.persistLocalFile();
    return { added, updated };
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
        headers: { 'User-Agent': 'NYONI-TECH-AutoUpdater/7.0' },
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
      const { added, updated } = this.mergeRemoteCommandItems(items, data.version);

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

  async syncFromGitHubRepo(repoInput?: string): Promise<GitHubSyncResult> {
    if (this.activeGitHubSync) {
      return this.activeGitHubSync;
    }

    this.activeGitHubSync = this._syncFromGitHubRepoInternal(repoInput).finally(() => {
      this.activeGitHubSync = null;
    });
    return this.activeGitHubSync;
  }

  private async _syncFromGitHubRepoInternal(repoInput?: string): Promise<GitHubSyncResult> {
    this.lastCheckedAt = new Date().toISOString();
    const spec = parseGitHubRepoSpec(repoInput);
    if (!spec) {
      const msg = `Invalid GitHub repo format. Example: ${DEFAULT_GITHUB_UPDATE_REPO}`;
      this.lastResult = msg;
      return {
        ok: false,
        repo: repoInput || this.githubRepo,
        branch: 'main',
        commitSha: '',
        commitMessage: '',
        addedPlugins: [],
        updatedPlugins: [],
        unchangedPlugins: 0,
        remoteCustomAdded: 0,
        remoteCustomUpdated: 0,
        loadedPlugins: pluginLoader.listPlugins().length,
        totalCommands: BOT_CONFIG.totalCommands,
        message: msg,
      };
    }

    const repoSlug = `${spec.owner}/${spec.repo}`;
    const repoUrl = `https://github.com/${repoSlug}`;
    const ghHeaders: Record<string, string> = {
      'User-Agent': 'NYONI-TECH-AutoUpdater/7.0',
      Accept: 'application/vnd.github+json',
    };
    if (process.env.GITHUB_TOKEN?.trim()) {
      ghHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
    }

    try {
      let branch = spec.branch;
      if (!branch) {
        const repoRes = await fetch(`https://api.github.com/repos/${repoSlug}`, {
          headers: ghHeaders,
          signal: AbortSignal.timeout(8000),
        });
        if (!repoRes.ok) {
          throw new Error(`GitHub repo lookup failed (HTTP ${repoRes.status})`);
        }
        const repoData = (await repoRes.json()) as { default_branch?: string };
        branch = repoData.default_branch || 'main';
      }

      // Fetch exact commit SHA + commit message so raw file downloads bypass branch CDN caching
      let commitSha = branch;
      let shortSha = branch;
      let commitMessage = 'Latest commit';
      try {
        const commitRes = await fetch(
          `https://api.github.com/repos/${repoSlug}/commits/${encodeURIComponent(branch)}`,
          { headers: ghHeaders, signal: AbortSignal.timeout(8000) }
        );
        if (commitRes.ok) {
          const commitData = (await commitRes.json()) as {
            sha?: string;
            commit?: { message?: string };
          };
          if (commitData.sha) {
            commitSha = commitData.sha;
            shortSha = commitData.sha.slice(0, 7);
          }
          if (commitData.commit?.message) {
            commitMessage = commitData.commit.message.split('\n')[0].trim().slice(0, 90);
          }
        }
      } catch {
        // Fallback to branch name if commit metadata lookup fails
      }

      const treeRes = await fetch(
        `https://api.github.com/repos/${repoSlug}/git/trees/${encodeURIComponent(commitSha)}?recursive=1`,
        { headers: ghHeaders, signal: AbortSignal.timeout(10000) }
      );
      if (!treeRes.ok) {
        throw new Error(`GitHub tree fetch failed (HTTP ${treeRes.status})`);
      }

      const treeData = (await treeRes.json()) as {
        tree?: Array<{ path?: string; type?: string; sha?: string }>;
      };
      const blobs = (treeData.tree || []).filter((entry) => entry.type === 'blob' && typeof entry.path === 'string');

      const pluginEntries = blobs.filter((entry) => {
        const p = entry.path!;
        if (!p.startsWith('plugins/')) return false;
        const rel = p.slice('plugins/'.length);
        if (!rel || rel.includes('..') || path.isAbsolute(rel)) return false;
        return /\.(mjs|js|cjs)$/i.test(rel);
      });

      fs.mkdirSync(PLUGINS_DIR, { recursive: true });
      const addedPlugins: string[] = [];
      const updatedPlugins: string[] = [];
      let unchangedPlugins = 0;

      // Download plugins in small concurrent batches (never touching sessions/)
      const batchSize = 6;
      for (let i = 0; i < pluginEntries.length; i += batchSize) {
        const batch = pluginEntries.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async (entry) => {
            const rel = entry.path!.slice('plugins/'.length);
            const targetPath = path.resolve(PLUGINS_DIR, rel);
            if (!targetPath.startsWith(PLUGINS_DIR + path.sep)) return;

            const rawUrl = `https://raw.githubusercontent.com/${repoSlug}/${encodeURIComponent(commitSha)}/${entry.path}`;
            const fileRes = await fetch(rawUrl, {
              headers: { 'User-Agent': 'NYONI-TECH-AutoUpdater/7.0' },
              signal: AbortSignal.timeout(9000),
            });
            if (!fileRes.ok) return;
            const remoteCode = await fileRes.text();

            const existed = fs.existsSync(targetPath);
            if (existed) {
              const localCode = fs.readFileSync(targetPath, 'utf-8');
              if (localCode === remoteCode) {
                unchangedPlugins += 1;
                return;
              }
              atomicWriteFileSync(targetPath, remoteCode);
              updatedPlugins.push(rel);
            } else {
              atomicWriteFileSync(targetPath, remoteCode);
              addedPlugins.push(rel);
            }
          })
        );
      }

      // Sync remote data/custom-commands.json if present in the repo
      let remoteCustomAdded = 0;
      let remoteCustomUpdated = 0;
      const hasCustomCmds = blobs.some((b) => b.path === 'data/custom-commands.json');
      if (hasCustomCmds) {
        try {
          const customUrl = `https://raw.githubusercontent.com/${repoSlug}/${encodeURIComponent(commitSha)}/data/custom-commands.json`;
          const customRes = await fetch(customUrl, {
            headers: { 'User-Agent': 'NYONI-TECH-AutoUpdater/7.0' },
            signal: AbortSignal.timeout(8000),
          });
          if (customRes.ok) {
            const parsed = (await customRes.json()) as { version?: string; commands?: unknown[] };
            if (Array.isArray(parsed.commands)) {
              const merged = this.mergeRemoteCommandItems(parsed.commands, parsed.version);
              remoteCustomAdded = merged.added;
              remoteCustomUpdated = merged.updated;
            }
          }
        } catch {
          // ignore custom-commands sync hiccup
        }
      }

      this.loadLocalFile(false);
      const reloadRes = await pluginLoader.reload();

      this.githubRepo = repoUrl;
      this.lastCommitSha = shortSha;
      this.lastCommitMessage = commitMessage;
      this.lastUpdatedAt = new Date().toISOString();

      const msg =
        `GitHub live update complete (${repoSlug}@${shortSha}): ` +
        `+${addedPlugins.length} new plugin(s), ${updatedPlugins.length} updated plugin(s), ` +
        `${BOT_CONFIG.totalCommands} commands active — 0 sessions disconnected!`;
      this.lastResult = msg;
      this.onLog(`[GitHubUpdate] ${msg}`);

      return {
        ok: true,
        repo: repoSlug,
        branch,
        commitSha: shortSha,
        commitMessage,
        addedPlugins,
        updatedPlugins,
        unchangedPlugins,
        remoteCustomAdded,
        remoteCustomUpdated,
        loadedPlugins: reloadRes.loaded,
        totalCommands: BOT_CONFIG.totalCommands,
        message: msg,
      };
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const msg = `GitHub update failed (${repoSlug}): ${errMsg}`;
      this.lastResult = msg;
      this.onLog(`[GitHubUpdate] ${msg}`);
      return {
        ok: false,
        repo: repoSlug,
        branch: spec.branch || 'main',
        commitSha: '',
        commitMessage: '',
        addedPlugins: [],
        updatedPlugins: [],
        unchangedPlugins: 0,
        remoteCustomAdded: 0,
        remoteCustomUpdated: 0,
        loadedPlugins: pluginLoader.listPlugins().length,
        totalCommands: BOT_CONFIG.totalCommands,
        message: msg,
      };
    }
  }

  async runUpdate(customUrlOrRepo?: string): Promise<AutoUpdateStatus & { message: string; sync?: GitHubSyncResult }> {
    this.loadLocalFile(false);
    this.lastCheckedAt = new Date().toISOString();
    const arg = customUrlOrRepo?.trim();

    if (arg && arg.toLowerCase() === 'local') {
      const reloadRes = await pluginLoader.reload();
      const msg = `Local hot-reload complete — ${reloadRes.loaded} plugin(s), ${this.commands.size} custom command(s), ${BOT_CONFIG.totalCommands} total commands. Zero downtime!`;
      this.lastResult = msg;
      this.onLog(`[AutoUpdate] ${msg}`);
      return { ...this.getStatus(), message: msg };
    }

    // If user passes a non-GitHub JSON manifest URL, fetch it directly + reload plugins
    const looksLikeJsonManifest =
      Boolean(arg) &&
      /^https?:\/\//i.test(arg!) &&
      !/github\.com/i.test(arg!);

    if (looksLikeJsonManifest) {
      const remote = await this.checkRemoteManifest(arg!);
      await pluginLoader.reload();
      return { ...this.getStatus(), message: remote.message };
    }

    // Otherwise sync live from GitHub repository (defaults to https://github.com/devnyoni/newmd)
    const sync = await this.syncFromGitHubRepo(arg);

    // Also pull UPDATE_MANIFEST_URL if configured
    if (process.env.UPDATE_MANIFEST_URL?.trim()) {
      await this.checkRemoteManifest(process.env.UPDATE_MANIFEST_URL.trim());
    }

    return {
      ...this.getStatus(),
      message: sync.message,
      sync,
    };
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
      pluginCount: pluginLoader.listPlugins().length,
      totalCommands: BOT_CONFIG.totalCommands,
      githubRepo: this.githubRepo,
      lastCommitSha: this.lastCommitSha,
      lastCommitMessage: this.lastCommitMessage,
      remoteUrlConfigured: true,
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
