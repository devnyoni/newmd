import fs from 'fs';
import path from 'path';
import type { WASocket, WAMessage } from '@whiskeysockets/baileys';

export interface GroupSecurityLog {
  ts: number;
  action: 'SPAM' | 'LINK' | 'WARN' | 'KICK' | 'CONFIG' | 'RESET';
  user: string;
  detail: string;
}

export interface GroupWarningRecord {
  count: number;
  lastReason: string;
  updatedAt: number;
}

export interface GroupSecurityConfig {
  enabled: boolean;
  antispam: boolean;
  antilink: boolean;
  alerts: boolean;
  autokick: boolean;
  maxWarnings: number;
  floodLimit: number;
  floodWindowSec: number;
  stats: {
    totalMessages: number;
    spamBlocked: number;
    linksBlocked: number;
    warningsIssued: number;
    kicksIssued: number;
  };
  warnings: Record<string, GroupWarningRecord>;
  logs: GroupSecurityLog[];
}

const STORE_FILE = path.resolve(process.cwd(), 'data', 'gc-security.json');
const MAX_LOGS_PER_GROUP = 30;
const MAX_TRACKED_GROUPS = 500;
const MAX_FLOOD_KEYS = 3000;
export const ANY_LINK_REGEX =
  /(?:https?:\/\/|ftp:\/\/|www\.|chat\.whatsapp\.com\/|whatsapp\.com\/|wa\.me\/|t\.me\/|youtu\.be\/|bit\.ly\/|tinyurl\.com\/|discord\.gg\/|fb\.watch\/|(?:^|[\s(>])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|net|org|io|co|me|tv|gg|ly|app|dev|site|xyz|info|biz|online|shop|store|club|tech|ai|tz|ke|ug|rw|za|ng|gh|uk|us|in|edu|gov|ac|cc|to|fm|link|click|top|live|pro|vip|page|bio|social)(?:\/[^\s]*)?(?=$|[\s),.!?<]))/i;

function createDefaultConfig(): GroupSecurityConfig {
  return {
    enabled: false,
    antispam: true,
    antilink: true,
    alerts: true,
    autokick: false,
    maxWarnings: 3,
    floodLimit: 6,
    floodWindowSec: 10,
    stats: {
      totalMessages: 0,
      spamBlocked: 0,
      linksBlocked: 0,
      warningsIssued: 0,
      kicksIssued: 0,
    },
    warnings: {},
    logs: [],
  };
}

class GroupSecurityManager {
  private groups = new Map<string, GroupSecurityConfig>();
  private floodTracker = new Map<string, number[]>();
  private activeUsers = new Map<string, Set<string>>();
  private antiLinkStrikes = new Map<string, number>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private loaded = false;

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    try {
      if (fs.existsSync(STORE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf-8')) as Record<string, GroupSecurityConfig>;
        if (parsed && typeof parsed === 'object') {
          for (const [jid, cfg] of Object.entries(parsed)) {
            if (!cfg || typeof cfg !== 'object') continue;
            const base = createDefaultConfig();
            this.groups.set(jid, {
              ...base,
              ...cfg,
              stats: { ...base.stats, ...(cfg.stats || {}) },
              warnings: cfg.warnings && typeof cfg.warnings === 'object' ? cfg.warnings : {},
              logs: Array.isArray(cfg.logs) ? cfg.logs.slice(0, MAX_LOGS_PER_GROUP) : [],
            });
          }
        }
      }
    } catch {
      // start fresh if corrupted
    }
  }

  private scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      try {
        const obj: Record<string, GroupSecurityConfig> = {};
        for (const [jid, cfg] of this.groups.entries()) {
          obj[jid] = cfg;
        }
        fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
        const tmp = `${STORE_FILE}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf-8');
        fs.renameSync(tmp, STORE_FILE);
      } catch {
        // ignore disk errors
      }
    }, 2500);
    this.saveTimer.unref?.();
  }

  getConfig(groupJid: string): GroupSecurityConfig {
    this.ensureLoaded();
    let cfg = this.groups.get(groupJid);
    if (!cfg) {
      cfg = createDefaultConfig();
      this.groups.set(groupJid, cfg);
      if (this.groups.size > MAX_TRACKED_GROUPS) {
        const oldest = this.groups.keys().next().value;
        if (oldest) this.groups.delete(oldest);
      }
    }
    return cfg;
  }

  private pushLog(cfg: GroupSecurityConfig, action: GroupSecurityLog['action'], user: string, detail: string): void {
    cfg.logs.unshift({ ts: Date.now(), action, user, detail: detail.slice(0, 120) });
    if (cfg.logs.length > MAX_LOGS_PER_GROUP) cfg.logs.length = MAX_LOGS_PER_GROUP;
    this.scheduleSave();
  }

  recordActivity(groupJid: string, userNum: string): void {
    const cfg = this.getConfig(groupJid);
    cfg.stats.totalMessages += 1;
    let users = this.activeUsers.get(groupJid);
    if (!users) {
      users = new Set<string>();
      this.activeUsers.set(groupJid, users);
    }
    if (userNum) users.add(userNum);
    if (users.size > 500) {
      const first = users.values().next().value;
      if (first) users.delete(first);
    }
    this.scheduleSave();
  }

  checkFlood(groupJid: string, userNum: string): boolean {
    const cfg = this.getConfig(groupJid);
    if (!cfg.enabled || !cfg.antispam) return false;

    const now = Date.now();
    const windowMs = cfg.floodWindowSec * 1000;
    const key = `${groupJid}:${userNum}`;
    const prev = (this.floodTracker.get(key) || []).filter((t) => now - t < windowMs);
    prev.push(now);
    this.floodTracker.set(key, prev);

    if (this.floodTracker.size > MAX_FLOOD_KEYS) {
      const oldest = this.floodTracker.keys().next().value;
      if (oldest) this.floodTracker.delete(oldest);
    }
    return prev.length > cfg.floodLimit;
  }

  addWarning(groupJid: string, userNum: string, reason: string): { count: number; max: number; shouldKick: boolean } {
    const cfg = this.getConfig(groupJid);
    const clean = userNum.replace(/\D/g, '') || userNum;
    const existing = cfg.warnings[clean] || { count: 0, lastReason: '', updatedAt: 0 };
    existing.count += 1;
    existing.lastReason = reason.slice(0, 100);
    existing.updatedAt = Date.now();
    cfg.warnings[clean] = existing;
    cfg.stats.warningsIssued += 1;
    this.pushLog(cfg, 'WARN', clean, `${reason} (${existing.count}/${cfg.maxWarnings})`);
    return {
      count: existing.count,
      max: cfg.maxWarnings,
      shouldKick: cfg.autokick && existing.count >= cfg.maxWarnings,
    };
  }

  resetWarning(groupJid: string, userNum: string): boolean {
    const cfg = this.getConfig(groupJid);
    if (userNum === 'all') {
      cfg.warnings = {};
      this.pushLog(cfg, 'RESET', 'admin', 'Cleared all warnings');
      return true;
    }
    const clean = userNum.replace(/\D/g, '') || userNum;
    if (cfg.warnings[clean]) {
      delete cfg.warnings[clean];
      this.pushLog(cfg, 'RESET', clean, 'Warning count cleared');
      return true;
    }
    return false;
  }

  recordAntiLinkStrike(groupJid: string, userNum: string): { strike: number; max: number; shouldRemove: boolean } {
    const clean = userNum.replace(/\D/g, '') || userNum;
    const key = `${groupJid}:${clean}`;
    const next = (this.antiLinkStrikes.get(key) ?? 0) + 1;
    this.antiLinkStrikes.set(key, next);
    if (this.antiLinkStrikes.size > MAX_FLOOD_KEYS) {
      const oldest = this.antiLinkStrikes.keys().next().value;
      if (oldest) this.antiLinkStrikes.delete(oldest);
    }
    this.recordBlock(groupJid, 'LINK', clean, `Link blocked (warning ${Math.min(next, 3)}/3)`);
    return {
      strike: next,
      max: 3,
      shouldRemove: next >= 3,
    };
  }

  resetAntiLinkStrike(groupJid: string, userNum: string): void {
    const clean = userNum.replace(/\D/g, '') || userNum;
    this.antiLinkStrikes.delete(`${groupJid}:${clean}`);
  }

  recordBlock(groupJid: string, kind: 'SPAM' | 'LINK', userNum: string, detail: string): void {
    const cfg = this.getConfig(groupJid);
    if (kind === 'SPAM') cfg.stats.spamBlocked += 1;
    else cfg.stats.linksBlocked += 1;
    this.pushLog(cfg, kind, userNum, detail);
  }

  recordKick(groupJid: string, userNum: string, detail: string): void {
    const cfg = this.getConfig(groupJid);
    cfg.stats.kicksIssued += 1;
    this.pushLog(cfg, 'KICK', userNum, detail);
  }

  setConfigFlag(
    groupJid: string,
    actor: string,
    patch: Partial<Pick<GroupSecurityConfig, 'enabled' | 'antispam' | 'antilink' | 'alerts' | 'autokick' | 'maxWarnings' | 'floodLimit'>>
  ): GroupSecurityConfig {
    const cfg = this.getConfig(groupJid);
    Object.assign(cfg, patch);
    this.pushLog(cfg, 'CONFIG', actor, `Updated ${Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(', ')}`);
    return cfg;
  }

  resetGroup(groupJid: string, actor: string): GroupSecurityConfig {
    const fresh = createDefaultConfig();
    fresh.logs.push({ ts: Date.now(), action: 'RESET', user: actor, detail: 'Security stats & logs reset' });
    this.groups.set(groupJid, fresh);
    this.activeUsers.delete(groupJid);
    this.scheduleSave();
    return fresh;
  }

  formatProgressBar(cfg: GroupSecurityConfig): { pct: number; bar: string } {
    const checks = [cfg.enabled, cfg.antispam, cfg.antilink, cfg.alerts, cfg.autokick];
    const active = cfg.enabled ? checks.filter(Boolean).length : 0;
    const pct = Math.round((active / checks.length) * 100);
    const filled = Math.round(pct / 10);
    return { pct, bar: `${'█'.repeat(filled)}${'░'.repeat(10 - filled)}` };
  }

  buildStatusCard(groupJid: string, botName: string, prefix: string): string {
    const cfg = this.getConfig(groupJid);
    const { pct, bar } = this.formatProgressBar(cfg);
    const uniqueCount = this.activeUsers.get(groupJid)?.size ?? 0;
    const totalWarnedUsers = Object.keys(cfg.warnings).length;
    const flag = (v: boolean) => (v ? 'ON ✅' : 'OFF ⚪');

    return [
      `╔══════════════════════════╗`,
      `║  🛡️ *${botName} GC SECURITY*`,
      `╚══════════════════════════╝`,
      `• *Master Shield:* ${flag(cfg.enabled)}`,
      `• *Protection:* [${bar}] *${pct}%*`,
      ``,
      `┏━━━「 ⚙️ *MODULES* 」━━━┓`,
      `┃ Anti-Spam: *${flag(cfg.antispam)}* _(${cfg.floodLimit} msgs/${cfg.floodWindowSec}s)_`,
      `┃ Link Guard: *${flag(cfg.antilink)}*`,
      `┃ Admin Alerts: *${flag(cfg.alerts)}*`,
      `┃ Auto-Kick: *${flag(cfg.autokick)}* _(at ${cfg.maxWarnings} warns)_`,
      `┗━━━━━━━━━━━━━━━━━━━━━━┛`,
      ``,
      `┏━━━「 📊 *ACTIVITY & STATS* 」━━━┓`,
      `┃ Messages Seen: *${cfg.stats.totalMessages}* _(${uniqueCount} active)_`,
      `┃ Spam Blocked: *${cfg.stats.spamBlocked}*`,
      `┃ Links Blocked: *${cfg.stats.linksBlocked}*`,
      `┃ Warnings: *${cfg.stats.warningsIssued}* _(${totalWarnedUsers} user(s))_`,
      `┃ Auto-Kicks: *${cfg.stats.kicksIssued}*`,
      `┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛`,
      ``,
      `_Controls:_`,
      `• *${prefix}gcsecurity on/off*`,
      `• *${prefix}gcsecurity antispam|links|alerts|autokick on/off*`,
      `• *${prefix}gcsecurity flood <3-20>* | *maxwarn <1-10>*`,
      `• *${prefix}gcsecurity warn @user [reason]*`,
      `• *${prefix}gcsecurity warnings* | *resetwarn @user|all*`,
      `• *${prefix}gcsecurity logs* | *reset*`,
    ].join('\n');
  }

  getOverview() {
    this.ensureLoaded();
    const list = Array.from(this.groups.entries()).map(([groupJid, cfg]) => ({
      groupJid,
      enabled: cfg.enabled,
      antispam: cfg.antispam,
      antilink: cfg.antilink,
      alerts: cfg.alerts,
      autokick: cfg.autokick,
      maxWarnings: cfg.maxWarnings,
      floodLimit: cfg.floodLimit,
      stats: cfg.stats,
      warnedUsers: Object.keys(cfg.warnings).length,
      recentLogs: cfg.logs.slice(0, 10),
    }));
    return {
      totalGroupsTracked: list.length,
      protectedGroups: list.filter((g) => g.enabled).length,
      groups: list,
    };
  }

  async enforceGuards(params: {
    sock: WASocket;
    msg: WAMessage;
    remoteJid: string;
    senderJid: string;
    senderNumber: string;
    text: string;
    isAdminOrOwner: boolean;
    sessionPhone: string;
    onLog: (entry: string) => void;
  }): Promise<boolean> {
    const { sock, msg, remoteJid, senderJid, senderNumber, text, isAdminOrOwner, sessionPhone, onLog } = params;
    const cfg = this.getConfig(remoteJid);
    this.recordActivity(remoteJid, senderNumber);

    if (!cfg.enabled || isAdminOrOwner) return false;

    const targetJid = msg.key.participant || senderJid;

    const handleViolation = async (kind: 'SPAM' | 'LINK', reason: string) => {
      let deleted = false;
      try {
        await sock.sendMessage(remoteJid, { delete: msg.key });
        deleted = true;
      } catch {
        deleted = false;
      }
      this.recordBlock(remoteJid, kind, senderNumber, reason);
      const warnRes = this.addWarning(remoteJid, senderNumber, reason);

      if (warnRes.shouldKick && targetJid) {
        let kicked = false;
        try {
          await sock.groupParticipantsUpdate(remoteJid, [targetJid], 'remove');
          kicked = true;
          this.recordKick(remoteJid, senderNumber, `Auto-kick after ${warnRes.count}/${warnRes.max} warnings`);
        } catch {
          kicked = false;
        }
        if (cfg.alerts) {
          await sock
            .sendMessage(remoteJid, {
              text: kicked
                ? `🚨 *ADMIN ALERT*\n@${senderNumber} reached *${warnRes.count}/${warnRes.max}* warnings (${reason}) and was removed.`
                : `🚨 *ADMIN ALERT*\n@${senderNumber} reached *${warnRes.count}/${warnRes.max}* warnings (${reason}). _(Make bot admin to auto-remove.)_`,
              mentions: [targetJid],
            })
            .catch(() => {});
        }
      } else if (cfg.alerts) {
        await sock
          .sendMessage(remoteJid, {
            text: `🛡️ *GC SECURITY — ${kind}*\n@${senderNumber} ${deleted ? 'message deleted' : 'detected'}: ${reason}\n• Warning: *${warnRes.count}/${warnRes.max}*`,
            mentions: targetJid ? [targetJid] : [],
          })
          .catch(() => {});
      }
      onLog(`[${sessionPhone}] GC Security (${kind}) -> +${senderNumber} in ${remoteJid} (${warnRes.count}/${warnRes.max})`);
    };

    if (cfg.antispam && this.checkFlood(remoteJid, senderNumber)) {
      await handleViolation('SPAM', `Spam flood (>${cfg.floodLimit} msgs/${cfg.floodWindowSec}s)`);
      return true;
    }

    if (cfg.antilink && text && ANY_LINK_REGEX.test(text)) {
      let deleted = false;
      try {
        await sock.sendMessage(remoteJid, { delete: msg.key });
        deleted = true;
      } catch {
        deleted = false;
      }
      const res = this.recordAntiLinkStrike(remoteJid, senderNumber);
      if (res.shouldRemove && targetJid) {
        let kicked = false;
        try {
          await sock.groupParticipantsUpdate(remoteJid, [targetJid], 'remove');
          kicked = true;
          this.resetAntiLinkStrike(remoteJid, senderNumber);
          this.recordKick(remoteJid, senderNumber, 'Auto-removed on 3rd anti-link strike');
        } catch {
          kicked = false;
        }
        await sock
          .sendMessage(remoteJid, {
            text: kicked
              ? `🚫 *ANTI-LINK (3/3 — REMOVED)*\n\n@${senderNumber} ametolewa kwenye group kwa kutuma link mara 3 licha ya kuonywa mara mbili.`
              : `🚫 *ANTI-LINK (3/3 — MAX WARNINGS)*\n\n@${senderNumber} ametuma link mara 3! _(Mpe bot uadmin ili aweze kufuta na kutoa remove moja kwa moja.)_`,
            mentions: [targetJid],
          })
          .catch(() => {});
      } else {
        await sock
          .sendMessage(remoteJid, {
            text:
              res.strike === 1
                ? `⚠️ *ANTI-LINK (Warning 1/3)*\n\n@${senderNumber}, link haziruhusiwi kwenye group hili! ${deleted ? 'Ujumbe wako umefutwa.' : '_(Mpe bot uadmin kufuta SMS.)_'}\n_Onyo la 1 kati ya 3 — ukifika mara 3 utapewa REMOVE._`
                : `🚨 *ANTI-LINK (Warning 2/3)*\n\n@${senderNumber}, hii ni *warning ya mwisho*! ${deleted ? 'Ujumbe umefutwa.' : ''}\n_Ukituma link tena mara ya 3 utapewa *REMOVE* moja kwa moja!_`,
            mentions: targetJid ? [targetJid] : [],
          })
          .catch(() => {});
      }
      onLog(`[${sessionPhone}] Anti-Link strike ${res.strike}/3 -> +${senderNumber} in ${remoteJid}`);
      return true;
    }

    return false;
  }
}

export const gcSecurity = new GroupSecurityManager();
