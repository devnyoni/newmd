import React, { useState } from 'react';
import {
  Check,
  Copy,
  Power,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { formatRuntime } from '../../shared/botData';
import type { BotSessionView } from './PairingStudio';

interface ActiveBotsPanelProps {
  sessions: BotSessionView[];
  logs: string[];
  onSelectSession: (session: BotSessionView) => void;
  onRefresh: () => void;
}

const TOGGLE_ITEMS: Array<{
  key: keyof BotSessionView['settings'];
  label: string;
}> = [
  { key: 'autoread', label: 'Auto Read' },
  { key: 'autotyping', label: 'Auto Typing' },
  { key: 'statusview', label: 'Status View' },
  { key: 'statuslike', label: 'Status Like' },
  { key: 'antilink', label: 'Anti-Link' },
  { key: 'antidelete', label: 'Anti-Delete' },
  { key: 'antivv', label: 'Anti View-Once' },
  { key: 'autovv', label: 'Auto-VV' },
  { key: 'chatbot', label: 'Chatbot AI' },
  { key: 'welcome', label: 'Group Welcome' },
];

export const ActiveBotsPanel: React.FC<ActiveBotsPanelProps> = ({
  sessions,
  logs,
  onSelectSession,
  onRefresh,
}) => {
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);
  const [busyPhone, setBusyPhone] = useState<string | null>(null);

  const toggleSetting = async (
    phone: string,
    key: keyof BotSessionView['settings'],
    currentVal: boolean
  ) => {
    await fetch(`/api/sessions/${phone}/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [key]: !currentVal }),
    });
    onRefresh();
  };

  const toggleMode = async (phone: string, currentMode: 'public' | 'private') => {
    await fetch(`/api/sessions/${phone}/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: currentMode === 'public' ? 'private' : 'public' }),
    });
    onRefresh();
  };

  const handleReconnect = async (phone: string) => {
    setBusyPhone(phone);
    try {
      await fetch(`/api/sessions/${phone}/reconnect`, { method: 'POST' });
      onRefresh();
    } finally {
      setBusyPhone(null);
    }
  };

  const handleDelete = async (phone: string, purge: boolean) => {
    setBusyPhone(phone);
    try {
      await fetch(`/api/sessions/${phone}?purge=${purge}`, { method: 'DELETE' });
      onRefresh();
    } finally {
      setBusyPhone(null);
    }
  };

  const handleCopySession = async (phone: string) => {
    const res = await fetch(`/api/sessions/${phone}/export`);
    const data = await res.json();
    if (res.ok && data.sessionId) {
      navigator.clipboard.writeText(data.sessionId);
      setCopiedPhone(phone);
      setTimeout(() => setCopiedPhone(null), 2000);
    }
  };

  return (
    <section id="bots" className="py-12 border-b border-slate-800/80">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-50">
            Deployed Bot Sessions
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Manage linked WhatsApp numbers, toggle live automation rules, or export SESSION_ID for Heroku.
          </p>
        </div>
        <div className="text-xs font-mono text-slate-400 tabular-nums">
          {sessions.filter((s) => s.status === 'online').length} online / {sessions.length} total
        </div>
      </div>

      {sessions.length === 0 ? (
        <div className="bg-[#11141a] border border-slate-800 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-200">
            No WhatsApp devices linked yet
          </p>
          <p className="text-xs text-slate-400 mt-1.5 max-w-md mx-auto">
            Enter a phone number above to generate a pairing code. Once linked in WhatsApp, the session appears here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {sessions.map((s) => {
            const runtime = s.connectedAt ? formatRuntime(Date.now() - s.connectedAt) : '0h 0m 0s';
            const statusText =
              s.status === 'online'
                ? 'Online'
                : s.status === 'pairing'
                ? 'Awaiting Pairing'
                : s.status === 'qr_ready'
                ? 'QR Ready'
                : s.status === 'connecting'
                ? 'Connecting'
                : s.status === 'error'
                ? 'Error'
                : 'Disconnected';

            const statusColor =
              s.status === 'online'
                ? 'text-emerald-400'
                : s.status === 'error'
                ? 'text-red-400'
                : 'text-amber-400';

            return (
              <div
                key={s.phone}
                className="bg-[#11141a] border border-slate-800 rounded-xl p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
                  <div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onSelectSession(s)}
                        className="text-base font-mono font-semibold text-slate-100 hover:text-emerald-400 transition-colors cursor-pointer"
                      >
                        +{s.phone}
                      </button>
                      <span className={`text-xs font-medium ${statusColor}`}>
                        {statusText}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1 font-mono tabular-nums">
                      <span>Prefix: {s.settings.prefix}</span>
                      <span aria-hidden="true">·</span>
                      <span>Runtime: {runtime}</span>
                      <span aria-hidden="true">·</span>
                      <span>Messages: {s.messageCount}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleMode(s.phone, s.settings.mode)}
                      className="px-3 py-1.5 text-xs font-medium bg-[#090b0e] hover:bg-slate-800 border border-slate-800 text-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Mode: {s.settings.mode}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopySession(s.phone)}
                      className="px-3 py-1.5 text-xs font-medium bg-[#090b0e] hover:bg-slate-800 border border-slate-800 text-slate-200 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {copiedPhone === s.phone ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          Copied ID
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Export ID
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={busyPhone === s.phone}
                      onClick={() => handleReconnect(s.phone)}
                      className="px-3 py-1.5 text-xs font-medium bg-[#090b0e] hover:bg-slate-800 border border-slate-800 text-slate-200 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Reconnect
                    </button>
                    <button
                      type="button"
                      disabled={busyPhone === s.phone}
                      onClick={() => handleDelete(s.phone, false)}
                      className="px-3 py-1.5 text-xs font-medium bg-[#090b0e] hover:bg-slate-800 border border-slate-800 text-slate-300 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Power className="w-3.5 h-3.5" />
                      Stop
                    </button>
                    <button
                      type="button"
                      disabled={busyPhone === s.phone}
                      onClick={() => handleDelete(s.phone, true)}
                      className="px-3 py-1.5 text-xs font-medium bg-red-950/40 hover:bg-red-900/50 border border-red-900/60 text-red-300 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>

                {/* Live Automation Toggles */}
                <div className="pt-4 flex flex-wrap gap-2">
                  {TOGGLE_ITEMS.map((item) => {
                    const enabled = Boolean(s.settings[item.key]);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => toggleSetting(s.phone, item.key, enabled)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          enabled
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-[#090b0e] border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {item.label}: {enabled ? 'ON' : 'OFF'}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {logs.length > 0 && (
        <div className="mt-6 bg-[#11141a] border border-slate-800 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-300 mb-2.5">Recent Bot Activity</p>
          <div className="max-h-40 overflow-y-auto space-y-1 font-mono text-xs text-slate-400">
            {logs.slice(0, 15).map((entry, idx) => (
              <div key={idx} className="truncate">
                {entry}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
