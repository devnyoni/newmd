import fs from 'fs';
import path from 'path';
import type { WASocket } from '@whiskeysockets/baileys';
import { mongoStore, type StoredGcScheduleDoc } from './mongoStore.ts';

export type GroupLockSchedule = StoredGcScheduleDoc;

const STORE_FILE = path.resolve(process.cwd(), 'data', 'gc-schedules.json');
const DEFAULT_TIMEZONE = process.env.BOT_TIMEZONE || 'Africa/Dar_es_Salaam';

export function parseTimeHHMM(raw: string): string | null {
  const cleaned = String(raw || '').trim().replace('.', ':');
  const match = cleaned.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function getCurrentZoneDateTime(timeZone = DEFAULT_TIMEZONE): {
  dateStr: string;
  timeStr: string;
  timeZone: string;
} {
  const now = new Date();
  let dateStr = '';
  let timeStr = '';
  let activeTz = timeZone;
  try {
    dateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    timeStr = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(now);
  } catch {
    activeTz = 'Africa/Dar_es_Salaam';
    dateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: activeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    timeStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: activeTz,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(now);
  }
  return { dateStr, timeStr, timeZone: activeTz };
}

class GroupScheduleManager {
  private schedules = new Map<string, GroupLockSchedule>();
  private loaded = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private getSocket: ((sessionPhone: string) => WASocket | null) | null = null;
  private onLog: (msg: string) => void = () => {};
  private runningTick = false;

  private keyOf(sessionPhone: string, groupJid: string): string {
    return `${sessionPhone}:${groupJid}`;
  }

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    try {
      if (fs.existsSync(STORE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf-8')) as GroupLockSchedule[];
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (!item?.sessionPhone || !item?.groupJid?.endsWith('@g.us')) continue;
            if (!item.lockTime && !item.unlockTime) continue;
            this.schedules.set(this.keyOf(item.sessionPhone, item.groupJid), {
              sessionPhone: item.sessionPhone,
              groupJid: item.groupJid,
              lockTime: item.lockTime ?? null,
              unlockTime: item.unlockTime ?? null,
              lastLockDate: item.lastLockDate ?? null,
              lastUnlockDate: item.lastUnlockDate ?? null,
              updatedAt: Number(item.updatedAt) || Date.now(),
            });
          }
        }
      }
    } catch {
      // start with empty schedules if file corrupted
    }
  }

  private persistLocal(): void {
    try {
      const list = Array.from(this.schedules.values());
      fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
      const tmp = `${STORE_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf-8');
      fs.renameSync(tmp, STORE_FILE);
    } catch {
      // ignore disk errors on read-only containers
    }
  }

  async syncFromMongo(): Promise<void> {
    this.ensureLoaded();
    const ok = await mongoStore.init();
    if (!ok) return;
    const docs = await mongoStore.listGcSchedules();
    for (const doc of docs) {
      if (!doc?.sessionPhone || !doc?.groupJid?.endsWith('@g.us')) continue;
      if (!doc.lockTime && !doc.unlockTime) continue;
      const key = this.keyOf(doc.sessionPhone, doc.groupJid);
      const local = this.schedules.get(key);
      if (!local || doc.updatedAt >= local.updatedAt) {
        this.schedules.set(key, { ...doc });
      }
    }
    this.persistLocal();
  }

  getSchedule(sessionPhone: string, groupJid: string): GroupLockSchedule | null {
    this.ensureLoaded();
    const found = this.schedules.get(this.keyOf(sessionPhone, groupJid));
    return found ? { ...found } : null;
  }

  async setLockTime(sessionPhone: string, groupJid: string, timeHHMM: string | null): Promise<GroupLockSchedule | null> {
    this.ensureLoaded();
    const cleanPhone = sessionPhone.replace(/\D/g, '');
    const key = this.keyOf(cleanPhone, groupJid);
    const existing = this.schedules.get(key) || {
      sessionPhone: cleanPhone,
      groupJid,
      lockTime: null,
      unlockTime: null,
      lastLockDate: null,
      lastUnlockDate: null,
      updatedAt: Date.now(),
    };
    existing.lockTime = timeHHMM;
    existing.lastLockDate = null;
    existing.updatedAt = Date.now();

    if (!existing.lockTime && !existing.unlockTime) {
      this.schedules.delete(key);
    } else {
      this.schedules.set(key, existing);
    }
    this.persistLocal();
    await mongoStore.upsertGcSchedule(existing);
    if (timeHHMM) {
      void this.tick();
    }
    return existing.lockTime || existing.unlockTime ? { ...existing } : null;
  }

  async setUnlockTime(sessionPhone: string, groupJid: string, timeHHMM: string | null): Promise<GroupLockSchedule | null> {
    this.ensureLoaded();
    const cleanPhone = sessionPhone.replace(/\D/g, '');
    const key = this.keyOf(cleanPhone, groupJid);
    const existing = this.schedules.get(key) || {
      sessionPhone: cleanPhone,
      groupJid,
      lockTime: null,
      unlockTime: null,
      lastLockDate: null,
      lastUnlockDate: null,
      updatedAt: Date.now(),
    };
    existing.unlockTime = timeHHMM;
    existing.lastUnlockDate = null;
    existing.updatedAt = Date.now();

    if (!existing.lockTime && !existing.unlockTime) {
      this.schedules.delete(key);
    } else {
      this.schedules.set(key, existing);
    }
    this.persistLocal();
    await mongoStore.upsertGcSchedule(existing);
    if (timeHHMM) {
      void this.tick();
    }
    return existing.lockTime || existing.unlockTime ? { ...existing } : null;
  }

  clearSessionSchedules(sessionPhone: string): void {
    this.ensureLoaded();
    const cleanPhone = sessionPhone.replace(/\D/g, '');
    let changed = false;
    for (const [k, v] of this.schedules.entries()) {
      if (v.sessionPhone === cleanPhone) {
        this.schedules.delete(k);
        changed = true;
      }
    }
    if (changed) this.persistLocal();
  }

  start(getSocket: (sessionPhone: string) => WASocket | null, onLog: (msg: string) => void): void {
    this.ensureLoaded();
    this.getSocket = getSocket;
    this.onLog = onLog;
    void this.syncFromMongo();
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      void this.tick();
    }, 15_000);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async tick(): Promise<void> {
    if (this.runningTick || !this.getSocket || this.schedules.size === 0) return;
    this.runningTick = true;
    try {
      const { dateStr, timeStr } = getCurrentZoneDateTime();
      let dirty = false;

      for (const sched of this.schedules.values()) {
        const sock = this.getSocket(sched.sessionPhone);
        if (!sock) continue;

        if (sched.lockTime && sched.lockTime === timeStr && sched.lastLockDate !== dateStr) {
          sched.lastLockDate = dateStr;
          sched.updatedAt = Date.now();
          dirty = true;
          try {
            await sock.groupSettingUpdate(sched.groupJid, 'announcement');
            await sock
              .sendMessage(sched.groupJid, {
                text: [
                  `🔒 *GROUP LOCKED (Kila Siku ${sched.lockTime})*`,
                  ``,
                  `Group limefungwa kiotomatiki — *Admins pekee* wanaweza kutuma ujumbe sasa.`,
                  sched.unlockTime
                    ? `🔓 _Litafunguliwa kiotomatiki saa *${sched.unlockTime}*._`
                    : `_Kuzima ratiba hii piga *.locktime off*._`,
                ].join('\n'),
              })
              .catch(() => {});
            this.onLog(`[${sched.sessionPhone}] Auto-locked ${sched.groupJid} at ${sched.lockTime}`);
          } catch {
            this.onLog(`[${sched.sessionPhone}] Failed auto-lock on ${sched.groupJid} (bot needs admin)`);
          }
          await mongoStore.upsertGcSchedule(sched);
        }

        if (sched.unlockTime && sched.unlockTime === timeStr && sched.lastUnlockDate !== dateStr) {
          sched.lastUnlockDate = dateStr;
          sched.updatedAt = Date.now();
          dirty = true;
          try {
            await sock.groupSettingUpdate(sched.groupJid, 'not_announcement');
            await sock
              .sendMessage(sched.groupJid, {
                text: [
                  `🔓 *GROUP UNLOCKED (Kila Siku ${sched.unlockTime})*`,
                  ``,
                  `Group limefunguliwa kiotomatiki — wanachama wote wanaweza kutuma ujumbe sasa!`,
                  sched.lockTime ? `🔒 _Litafungwa tena saa *${sched.lockTime}*._` : ``,
                ]
                  .filter(Boolean)
                  .join('\n'),
              })
              .catch(() => {});
            this.onLog(`[${sched.sessionPhone}] Auto-unlocked ${sched.groupJid} at ${sched.unlockTime}`);
          } catch {
            this.onLog(`[${sessionPhoneOrFallback(sched)}] Failed auto-unlock on ${sched.groupJid} (bot needs admin)`);
          }
          await mongoStore.upsertGcSchedule(sched);
        }
      }

      if (dirty) {
        this.persistLocal();
      }
    } finally {
      this.runningTick = false;
    }
  }
}

function sessionPhoneOrFallback(sched: GroupLockSchedule): string {
  return sched.sessionPhone || 'bot';
}

export const groupSchedule = new GroupScheduleManager();
