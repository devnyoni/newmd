import fs from 'fs';
import path from 'path';
import mongoose, { Schema, type Model } from 'mongoose';
import {
  initAuthCreds,
  BufferJSON,
  proto,
  type AuthenticationCreds,
  type AuthenticationState,
  type SignalDataSet,
  type SignalDataTypeMap,
} from '@whiskeysockets/baileys';
import { BOT_CONFIG, BotSessionSettings, DEFAULT_SESSION_SETTINGS } from '../shared/botData.ts';

interface BotSessionDoc {
  phone: string;
  registered: boolean;
  credsJson: string | null;
  settings: Record<string, unknown>;
  pushName: string | null;
  connectedAt: number | null;
  updatedAt: Date;
}

interface BotAuthKeyDoc {
  phone: string;
  keyId: string;
  valueJson: string;
  updatedAt: Date;
}

export interface StoredGcScheduleDoc {
  sessionPhone: string;
  groupJid: string;
  lockTime: string | null;
  unlockTime: string | null;
  lastLockDate: string | null;
  lastUnlockDate: string | null;
  updatedAt: number;
}

const BotSessionSchema = new Schema<BotSessionDoc>(
  {
    phone: { type: String, required: true, unique: true, index: true },
    registered: { type: Boolean, default: false, index: true },
    credsJson: { type: String, default: null },
    settings: { type: Schema.Types.Mixed, default: () => ({}) },
    pushName: { type: String, default: null },
    connectedAt: { type: Number, default: null },
    updatedAt: { type: Date, default: Date.now },
  },
  { versionKey: false, minimize: false }
);

const BotAuthKeySchema = new Schema<BotAuthKeyDoc>(
  {
    phone: { type: String, required: true },
    keyId: { type: String, required: true },
    valueJson: { type: String, required: true },
    updatedAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

BotAuthKeySchema.index({ phone: 1, keyId: 1 }, { unique: true });

const BotGcScheduleSchema = new Schema<StoredGcScheduleDoc>(
  {
    sessionPhone: { type: String, required: true, index: true },
    groupJid: { type: String, required: true },
    lockTime: { type: String, default: null },
    unlockTime: { type: String, default: null },
    lastLockDate: { type: String, default: null },
    lastUnlockDate: { type: String, default: null },
    updatedAt: { type: Number, default: Date.now },
  },
  { versionKey: false }
);

BotGcScheduleSchema.index({ sessionPhone: 1, groupJid: 1 }, { unique: true });

const BotSessionModel: Model<BotSessionDoc> =
  (mongoose.models.BotSession as Model<BotSessionDoc>) ||
  mongoose.model<BotSessionDoc>('BotSession', BotSessionSchema, 'xero_sessions');

const BotAuthKeyModel: Model<BotAuthKeyDoc> =
  (mongoose.models.BotAuthKey as Model<BotAuthKeyDoc>) ||
  mongoose.model<BotAuthKeyDoc>('BotAuthKey', BotAuthKeySchema, 'xero_auth_keys');

const BotGcScheduleModel: Model<StoredGcScheduleDoc> =
  (mongoose.models.BotGcSchedule as Model<StoredGcScheduleDoc>) ||
  mongoose.model<StoredGcScheduleDoc>('BotGcSchedule', BotGcScheduleSchema, 'xero_gc_schedules');

const SESSIONS_ROOT = path.resolve(process.cwd(), 'sessions');

function sanitizeMongoUri(raw?: string): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (/^mongodb(\+srv)?:\/\//i.test(val)) return val;
  return '';
}

function redactUriFromError(errMsg: string): string {
  return errMsg.replace(/mongodb(\+srv)?:\/\/[^\s@]+@/gi, 'mongodb$1://***:***@');
}

function assertValidPhone(phoneRaw: string): string {
  const clean = String(phoneRaw || '').replace(/\D/g, '');
  if (!/^\d{8,15}$/.test(clean)) {
    throw new Error('Invalid phone identifier.');
  }
  return clean;
}

function fixFileName(name: string): string {
  return name.replace(/\//g, '__').replace(/:/g, '-');
}

interface PendingKeyDelta {
  upserts: Map<string, string>;
  deletes: Set<string>;
  timer: ReturnType<typeof setTimeout> | null;
}

class MongoSessionStore {
  private uri = '';
  private initPromise: Promise<boolean> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private credsCache = new Map<string, string>();
  private keyCache = new Map<string, Map<string, string>>();
  private settingsCache = new Map<string, BotSessionSettings>();
  private pendingKeys = new Map<string, PendingKeyDelta>();
  private pendingCredsTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private logHandler: (msg: string) => void = () => {};

  setLogger(fn: (msg: string) => void) {
    this.logHandler = fn;
  }

  private getConfiguredUri(): string {
    return sanitizeMongoUri(
      process.env.MONGODB_URI ||
        process.env.MONGO_URL ||
        process.env.MONGO_URI ||
        process.env.MONGODB_URL
    );
  }

  isConfigured(): boolean {
    return Boolean(this.getConfiguredUri());
  }

  isConnected(): boolean {
    return mongoose.connection.readyState === 1;
  }

  getStorageLabel(): 'mongodb' | 'local' {
    return this.isConnected() ? 'mongodb' : 'local';
  }

  async init(): Promise<boolean> {
    if (this.isConnected()) return true;
    const configured = this.getConfiguredUri();
    if (!configured) return false;
    this.uri = configured;

    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        mongoose.set('strictQuery', true);

        mongoose.connection.removeAllListeners('disconnected');
        mongoose.connection.removeAllListeners('error');

        mongoose.connection.on('disconnected', () => {
          this.logHandler('MongoDB disconnected; attempting reconnect...');
          this.scheduleReconnect();
        });

        mongoose.connection.on('error', (err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          this.logHandler(`MongoDB error: ${redactUriFromError(msg).slice(0, 140)}`);
        });

        await mongoose.connect(this.uri, {
          maxPoolSize: 30,
          minPoolSize: 5,
          maxIdleTimeMS: 60_000,
          serverSelectionTimeoutMS: 6_000,
          socketTimeoutMS: 45_000,
          heartbeatFrequencyMS: 10_000,
          retryWrites: true,
        });

        this.logHandler('MongoDB connected (Mongoose pool active for fast 24/7 sessions)');
        return true;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logHandler(`MongoDB unavailable (${redactUriFromError(msg).slice(0, 120)}); using local storage`);
        this.initPromise = null;
        return false;
      }
    })();

    return this.initPromise;
  }

  private scheduleReconnect() {
    if (this.reconnectTimer || !this.uri) return;
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      if (this.isConnected()) return;
      this.initPromise = null;
      await this.init();
    }, 5_000);
    this.reconnectTimer.unref?.();
  }

  private getOrCreateKeyMap(phone: string): Map<string, string> {
    let map = this.keyCache.get(phone);
    if (!map) {
      map = new Map<string, string>();
      this.keyCache.set(phone, map);
    }
    return map;
  }

  private scheduleKeyFlush(phone: string) {
    const delta = this.pendingKeys.get(phone);
    if (!delta || delta.timer) return;
    delta.timer = setTimeout(() => {
      delta.timer = null;
      void this.flushPhoneKeys(phone);
    }, 350);
    delta.timer.unref?.();
  }

  private async flushPhoneKeys(phone: string): Promise<void> {
    if (!this.isConnected()) return;
    const delta = this.pendingKeys.get(phone);
    if (!delta) return;
    if (delta.timer) {
      clearTimeout(delta.timer);
      delta.timer = null;
    }
    if (delta.upserts.size === 0 && delta.deletes.size === 0) return;

    const upserts = Array.from(delta.upserts.entries());
    const deletes = Array.from(delta.deletes.values());
    delta.upserts.clear();
    delta.deletes.clear();

    const now = new Date();
    const ops: mongoose.AnyBulkWriteOperation<BotAuthKeyDoc>[] = [];
    for (const [keyId, valueJson] of upserts) {
      ops.push({
        updateOne: {
          filter: { phone: { $eq: phone }, keyId: { $eq: keyId } },
          update: {
            $set: { phone, keyId, valueJson, updatedAt: now },
          },
          upsert: true,
        },
      });
    }
    if (deletes.length > 0) {
      ops.push({
        deleteMany: {
          filter: { phone: { $eq: phone }, keyId: { $in: deletes } },
        },
      });
    }

    if (ops.length > 0) {
      try {
        await BotAuthKeyModel.bulkWrite(ops, { ordered: false });
      } catch {
        // non-fatal: values stay intact in RAM cache and next update will retry
      }
    }
  }

  private async flushCredsNow(phone: string, credsJson: string, registered: boolean): Promise<void> {
    if (!this.isConnected()) return;
    try {
      await BotSessionModel.updateOne(
        { phone: { $eq: phone } },
        {
          $set: {
            phone,
            registered,
            credsJson,
            updatedAt: new Date(),
          },
        },
        { upsert: true }
      );
    } catch {
      // ignore transient write errors
    }
  }

  private scheduleCredsFlush(phone: string, credsJson: string, registered: boolean) {
    const existingTimer = this.pendingCredsTimers.get(phone);
    if (existingTimer) clearTimeout(existingTimer);
    const timer = setTimeout(() => {
      this.pendingCredsTimers.delete(phone);
      void this.flushCredsNow(phone, credsJson, registered);
    }, 300);
    timer.unref?.();
    this.pendingCredsTimers.set(phone, timer);
  }

  async createAuthState(phoneRaw: string): Promise<{
    state: AuthenticationState;
    saveCreds: () => Promise<void>;
  }> {
    const phone = assertValidPhone(phoneRaw);
    await this.init();
    await this.flushPhoneKeys(phone);

    const sessionDir = path.join(SESSIONS_ROOT, phone);
    const credsDiskPath = path.join(sessionDir, 'creds.json');
    const keyMap = this.getOrCreateKeyMap(phone);

    let creds: AuthenticationCreds | null = null;

    if (this.isConnected()) {
      const [doc, keyDocs] = await Promise.all([
        BotSessionModel.findOne({ phone: { $eq: phone } }).lean(),
        BotAuthKeyModel.find({ phone: { $eq: phone } }, { keyId: 1, valueJson: 1 }).lean(),
      ]);

      if (doc?.credsJson) {
        this.credsCache.set(phone, doc.credsJson);
        try {
          creds = JSON.parse(doc.credsJson, BufferJSON.reviver) as AuthenticationCreds;
        } catch {
          creds = null;
        }
      }

      if (doc?.settings && typeof doc.settings === 'object') {
        this.settingsCache.set(phone, {
          ...DEFAULT_SESSION_SETTINGS,
          botName: BOT_CONFIG.botName,
          ownerNumber: BOT_CONFIG.ownerNumber,
          prefix: BOT_CONFIG.prefix,
          mode: BOT_CONFIG.mode,
          ...(doc.settings as Partial<BotSessionSettings>),
        });
      }

      for (const k of keyDocs) {
        if (k.keyId && typeof k.valueJson === 'string') {
          keyMap.set(k.keyId, k.valueJson);
        }
      }
    }

    // One-time seamless migration if local creds exist on disk & Mongo has none yet
    if (!creds && fs.existsSync(credsDiskPath)) {
      try {
        const rawCreds = fs.readFileSync(credsDiskPath, 'utf-8');
        creds = JSON.parse(rawCreds, BufferJSON.reviver) as AuthenticationCreds;
        this.credsCache.set(phone, rawCreds);

        if (this.isConnected()) {
          await this.flushCredsNow(phone, rawCreds, Boolean(creds?.registered));

          // Also import existing local Signal keys in background so multi-device encryption stays unbroken
          if (fs.existsSync(sessionDir)) {
            const files = fs.readdirSync(sessionDir);
            const bulkOps: mongoose.AnyBulkWriteOperation<BotAuthKeyDoc>[] = [];
            const now = new Date();
            for (const f of files) {
              if (f === 'creds.json' || f === 'creds.json.bak' || f === 'settings.json' || !f.endsWith('.json')) {
                continue;
              }
              const keyId = f.slice(0, -5);
              if (keyMap.has(keyId)) continue;
              try {
                const val = fs.readFileSync(path.join(sessionDir, f), 'utf-8');
                keyMap.set(keyId, val);
                bulkOps.push({
                  updateOne: {
                    filter: { phone: { $eq: phone }, keyId: { $eq: keyId } },
                    update: { $set: { phone, keyId, valueJson: val, updatedAt: now } },
                    upsert: true,
                  },
                });
              } catch {
                // skip unreadable key file
              }
            }
            if (bulkOps.length > 0) {
              await BotAuthKeyModel.bulkWrite(bulkOps, { ordered: false }).catch(() => {});
            }
          }
        }
      } catch {
        creds = null;
      }
    }

    if (!creds) {
      creds = initAuthCreds();
    }

    const persistCredsNow = async () => {
      const raw = JSON.stringify(creds, BufferJSON.replacer);
      this.credsCache.set(phone, raw);
      this.scheduleCredsFlush(phone, raw, Boolean(creds?.registered));
      // Mirror lightweight backup locally when filesystem is writable
      try {
        if (!fs.existsSync(sessionDir)) fs.mkdirSync(sessionDir, { recursive: true });
        fs.writeFileSync(credsDiskPath, JSON.stringify(creds, BufferJSON.replacer, 2), 'utf-8');
      } catch {
        // ignore read-only disk environments
      }
    };

    const state: AuthenticationState = {
      creds,
      keys: {
        get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
          const data: { [id: string]: SignalDataTypeMap[T] } = {};
          for (const id of ids) {
            const keyId = fixFileName(`${type}-${id}`);
            const raw = keyMap.get(keyId);
            if (!raw) continue;
            try {
              let value = JSON.parse(raw, BufferJSON.reviver);
              if (type === 'app-state-sync-key' && value) {
                value = proto.Message.AppStateSyncKeyData.fromObject(value);
              }
              data[id] = value as SignalDataTypeMap[T];
            } catch {
              // ignore corrupt key entry
            }
          }
          return data;
        },
        set: async (data: SignalDataSet) => {
          let delta = this.pendingKeys.get(phone);
          if (!delta) {
            delta = { upserts: new Map(), deletes: new Set(), timer: null };
            this.pendingKeys.set(phone, delta);
          }

          for (const category of Object.keys(data) as Array<keyof SignalDataSet>) {
            const catData = data[category];
            if (!catData) continue;
            for (const id of Object.keys(catData)) {
              const value = catData[id];
              const keyId = fixFileName(`${String(category)}-${id}`);
              if (value) {
                const serialized = JSON.stringify(value, BufferJSON.replacer);
                keyMap.set(keyId, serialized);
                delta.deletes.delete(keyId);
                delta.upserts.set(keyId, serialized);
              } else {
                keyMap.delete(keyId);
                delta.upserts.delete(keyId);
                delta.deletes.add(keyId);
              }
            }
          }

          this.scheduleKeyFlush(phone);
        },
      },
    };

    return {
      state,
      saveCreds: persistCredsNow,
    };
  }

  getCachedCredsJson(phoneRaw: string): string | null {
    const clean = phoneRaw.replace(/\D/g, '');
    return this.credsCache.get(clean) ?? null;
  }

  async hasRegisteredCreds(phoneRaw: string): Promise<boolean> {
    const clean = phoneRaw.replace(/\D/g, '');
    if (!/^\d{8,15}$/.test(clean)) return false;

    const cached = this.credsCache.get(clean);
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as { registered?: boolean };
        if (parsed.registered) return true;
      } catch {
        // fallback
      }
    }

    if (this.isConnected()) {
      const doc = await BotSessionModel.findOne(
        { phone: { $eq: clean } },
        { registered: 1 }
      ).lean();
      if (doc?.registered) return true;
    }
    return false;
  }

  async saveImportedCreds(phoneRaw: string, formattedCredsJson: string): Promise<void> {
    const phone = assertValidPhone(phoneRaw);
    this.credsCache.set(phone, formattedCredsJson);
    await this.init();
    if (this.isConnected()) {
      let registered = true;
      try {
        const parsed = JSON.parse(formattedCredsJson) as { registered?: boolean };
        registered = parsed.registered !== false;
      } catch {
        registered = true;
      }
      await this.flushCredsNow(phone, formattedCredsJson, registered);
    }
  }

  async listRegisteredPhones(): Promise<string[]> {
    await this.init();
    if (!this.isConnected()) return [];
    try {
      const docs = await BotSessionModel.find(
        { registered: { $eq: true } },
        { phone: 1, settings: 1, credsJson: 1 }
      ).lean();
      const phones: string[] = [];
      for (const doc of docs) {
        if (!doc.phone || !/^\d{8,15}$/.test(doc.phone)) continue;
        if (doc.credsJson) {
          this.credsCache.set(doc.phone, doc.credsJson);
        }
        if (doc.settings && typeof doc.settings === 'object') {
          this.settingsCache.set(doc.phone, {
            ...DEFAULT_SESSION_SETTINGS,
            botName: BOT_CONFIG.botName,
            ownerNumber: BOT_CONFIG.ownerNumber,
            prefix: BOT_CONFIG.prefix,
            mode: BOT_CONFIG.mode,
            ...(doc.settings as Partial<BotSessionSettings>),
          });
        }
        phones.push(doc.phone);
      }
      return phones;
    } catch {
      return [];
    }
  }

  getCachedSettings(phoneRaw: string): BotSessionSettings | null {
    const clean = phoneRaw.replace(/\D/g, '');
    return this.settingsCache.get(clean) ?? null;
  }

  async saveSettings(phoneRaw: string, settings: BotSessionSettings, pushName?: string | null, connectedAt?: number | null) {
    const phone = phoneRaw.replace(/\D/g, '');
    if (!/^\d{8,15}$/.test(phone)) return;
    this.settingsCache.set(phone, settings);
    if (!this.isConnected()) return;
    try {
      const updatePayload: Record<string, unknown> = {
        settings,
        updatedAt: new Date(),
      };
      if (pushName !== undefined) updatePayload.pushName = pushName;
      if (connectedAt !== undefined) updatePayload.connectedAt = connectedAt;
      await BotSessionModel.updateOne(
        { phone: { $eq: phone } },
        { $set: updatePayload },
        { upsert: true }
      );
    } catch {
      // ignore non-critical settings sync error
    }
  }

  async deleteSession(phoneRaw: string): Promise<void> {
    const clean = phoneRaw.replace(/\D/g, '');
    if (!/^\d{8,15}$/.test(clean)) return;

    this.credsCache.delete(clean);
    this.keyCache.delete(clean);
    this.settingsCache.delete(clean);

    const delta = this.pendingKeys.get(clean);
    if (delta?.timer) clearTimeout(delta.timer);
    this.pendingKeys.delete(clean);

    const credsTimer = this.pendingCredsTimers.get(clean);
    if (credsTimer) clearTimeout(credsTimer);
    this.pendingCredsTimers.delete(clean);

    if (this.isConnected()) {
      await Promise.all([
        BotSessionModel.deleteOne({ phone: { $eq: clean } }),
        BotAuthKeyModel.deleteMany({ phone: { $eq: clean } }),
        BotGcScheduleModel.deleteMany({ sessionPhone: { $eq: clean } }),
      ]).catch(() => {});
    }
  }

  async listGcSchedules(): Promise<StoredGcScheduleDoc[]> {
    if (!this.isConnected()) return [];
    try {
      return await BotGcScheduleModel.find({}, { _id: 0 }).lean();
    } catch {
      return [];
    }
  }

  async upsertGcSchedule(doc: StoredGcScheduleDoc): Promise<void> {
    if (!this.isConnected()) return;
    if (!/^\d{8,15}$/.test(doc.sessionPhone) || !doc.groupJid.endsWith('@g.us')) return;
    try {
      if (!doc.lockTime && !doc.unlockTime) {
        await BotGcScheduleModel.deleteOne({
          sessionPhone: { $eq: doc.sessionPhone },
          groupJid: { $eq: doc.groupJid },
        });
        return;
      }
      await BotGcScheduleModel.updateOne(
        { sessionPhone: { $eq: doc.sessionPhone }, groupJid: { $eq: doc.groupJid } },
        {
          $set: {
            sessionPhone: doc.sessionPhone,
            groupJid: doc.groupJid,
            lockTime: doc.lockTime,
            unlockTime: doc.unlockTime,
            lastLockDate: doc.lastLockDate,
            lastUnlockDate: doc.lastUnlockDate,
            updatedAt: doc.updatedAt,
          },
        },
        { upsert: true }
      );
    } catch {
      // ignore transient DB sync error
    }
  }

  async flushAll(): Promise<void> {
    for (const [phone, timer] of this.pendingCredsTimers.entries()) {
      clearTimeout(timer);
      this.pendingCredsTimers.delete(phone);
      const cached = this.credsCache.get(phone);
      if (cached) {
        let registered = false;
        try {
          registered = Boolean((JSON.parse(cached) as { registered?: boolean }).registered);
        } catch {
          registered = false;
        }
        await this.flushCredsNow(phone, cached, registered);
      }
    }

    const phones = Array.from(this.pendingKeys.keys());
    await Promise.all(phones.map((phone) => this.flushPhoneKeys(phone)));

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect().catch(() => {});
    }
  }
}

export const mongoStore = new MongoSessionStore();
