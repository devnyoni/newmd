import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  GitBranch,
  KeyRound,
  Radio,
  Rocket,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { BOT_CONFIG } from '../../shared/botData';

interface ConfigVarRow {
  key: string;
  value: string;
  note: string;
  required?: boolean;
}

const DEPLOY_STEPS = [
  {
    num: '01',
    title: 'Push to GitHub',
    desc: 'Upload this project to a GitHub repository and connect the branch directly. Node 22 reads Procfile automatically.',
    icon: GitBranch,
  },
  {
    num: '02',
    title: 'Launch on Heroku',
    desc: 'Click the 1-click button below or run the CLI commands to start your web dyno with Node 22.',
    icon: Rocket,
  },
  {
    num: '03',
    title: 'Link & Auto-Deploy',
    desc: 'Pair your WhatsApp number on your live Heroku link — commands activate and your channel auto-joins.',
    icon: Radio,
  },
];

export const HerokuDeploySection: React.FC = () => {
  const [repoUrl, setRepoUrl] = useState('');
  const [appName, setAppName] = useState('xero-md-bot');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const sanitizedApp = useMemo(() => {
    const cleaned = appName
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    return cleaned || 'xero-md-bot';
  }, [appName]);

  const keepAliveUrl = `https://${sanitizedApp}.herokuapp.com`;

  const configVars: ConfigVarRow[] = useMemo(
    () => [
      { key: 'BOT_NAME', value: BOT_CONFIG.botName, note: 'Menu & bot display name', required: true },
      { key: 'OWNER_NUMBER', value: BOT_CONFIG.ownerNumber, note: 'Owner number (no + sign)', required: true },
      { key: 'PREFIX', value: BOT_CONFIG.prefix, note: 'Command prefix', required: true },
      { key: 'MODE', value: BOT_CONFIG.mode, note: 'public or private', required: true },
      {
        key: 'CHANNEL_JID',
        value: BOT_CONFIG.channelJid,
        note: 'Auto-joined newsletter on link',
        required: true,
      },
      { key: 'CHANNEL_URL', value: BOT_CONFIG.channelUrl, note: 'Official channel invite link' },
      { key: 'KEEP_ALIVE_URL', value: keepAliveUrl, note: 'Self-ping URL (prevents sleeping)' },
      { key: 'MONGODB_URI', value: '<your Mongoose / MongoDB URL>', note: 'Keeps all paired bots online 24/7 & fast' },
      { key: 'SESSION_ID', value: '<paste from Export ID>', note: 'Keeps login after dyno restarts' },
      { key: 'GEMINI_API_KEY', value: '<your Gemini key>', note: 'Enables .ai & .chatbot replies' },
    ],
    [keepAliveUrl]
  );

  const herokuCliSnippet = useMemo(
    () =>
      [
        'heroku login',
        `heroku create ${sanitizedApp}`,
        `heroku config:set BOT_NAME="${BOT_CONFIG.botName}" OWNER_NUMBER="${BOT_CONFIG.ownerNumber}" PREFIX="${BOT_CONFIG.prefix}" MODE="${BOT_CONFIG.mode}" CHANNEL_JID="${BOT_CONFIG.channelJid}" CHANNEL_URL="${BOT_CONFIG.channelUrl}" KEEP_ALIVE_URL="${keepAliveUrl}"`,
        'git push heroku main',
        'heroku ps:scale web=1',
      ].join('\n'),
    [sanitizedApp, keepAliveUrl]
  );

  const deployLink = repoUrl.trim()
    ? `https://heroku.com/deploy?template=${encodeURIComponent(repoUrl.trim())}`
    : 'https://dashboard.heroku.com/new';

  const copyText = (id: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <section id="heroku" className="py-14">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div className="max-w-2xl">
          <p className="text-xs font-medium tracking-wide text-emerald-400 mb-2">
            Heroku-24 Production Deploy
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-50">
            Launch your own 24/7 XERO-MD URL
          </h2>
          <p className="text-sm text-slate-400 mt-2 leading-relaxed">
            Pre-configured with <code className="text-slate-200">Procfile</code>, self-ping keep-alive, and automatic newsletter joining on device link.
          </p>
        </div>
        <div className="text-xs font-mono text-slate-400 tabular-nums">
          Stack: heroku-24 · Node 22.x · {BOT_CONFIG.totalCommands} cmds
        </div>
      </div>

      {/* 3-Step Visual Launch Flow */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        {DEPLOY_STEPS.map((step, idx) => {
          const Icon = step.icon;
          return (
            <div
              key={step.num}
              className="relative bg-[#11141a] border border-slate-800 rounded-xl p-5 flex flex-col gap-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-xs font-semibold text-emerald-400 tabular-nums">
                    {step.num}
                  </span>
                  <Icon className="w-4 h-4 text-slate-300" />
                </div>
                {idx < DEPLOY_STEPS.length - 1 && (
                  <ArrowRight className="hidden md:block w-4 h-4 text-slate-700" />
                )}
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-100">{step.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed mt-1">{step.desc}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive Generator + CLI Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch mb-6">
        <div className="lg:col-span-5 bg-[#11141a] border border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-100">
                1-Click Deploy Builder
              </h3>
              <span className="text-[11px] font-mono text-emerald-400">
                Procfile ready
              </span>
            </div>

            <div>
              <label
                htmlFor="heroku-app-name"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Heroku App Name
              </label>
              <input
                id="heroku-app-name"
                type="text"
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                placeholder="xero-md-bot"
                className="w-full bg-[#090b0e] border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-lg px-3.5 py-2.5 text-xs font-mono text-slate-100 placeholder:text-slate-600"
              />
              <p className="text-[11px] font-mono text-slate-500 mt-1.5 truncate">
                Live URL: {keepAliveUrl}
              </p>
            </div>

            <div>
              <label
                htmlFor="heroku-repo-url"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                GitHub Repository URL
              </label>
              <input
                id="heroku-repo-url"
                type="url"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/username/xero-md-bot"
                className="w-full bg-[#090b0e] border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-lg px-3.5 py-2.5 text-xs font-mono text-slate-100 placeholder:text-slate-600"
              />
            </div>

            {/* Auto-Join Newsletter Summary */}
            <div className="bg-[#090b0e] border border-slate-800 rounded-lg p-3.5 flex items-start gap-3">
              <Radio className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-slate-200">
                  Auto-Join Channel on Link
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                  Every number linked through this portal automatically follows your newsletter channel:
                </p>
                <p className="text-[11px] font-mono text-emerald-400 mt-1 truncate">
                  {BOT_CONFIG.channelJid}
                </p>
              </div>
            </div>
          </div>

          <a
            href={deployLink}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full px-4 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm rounded-lg flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Rocket className="w-4 h-4" />
            <span>Deploy to Heroku</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="lg:col-span-7 bg-[#11141a] border border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-slate-100">
                <Terminal className="w-4 h-4 text-emerald-400" />
                <h3 className="text-base font-semibold">Custom Heroku CLI Script</h3>
              </div>
              <button
                type="button"
                onClick={() => copyText('cli', herokuCliSnippet)}
                className="px-3 py-1.5 bg-[#090b0e] hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedId === 'cli' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copied Script
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Script
                  </>
                )}
              </button>
            </div>

            <pre className="bg-[#090b0e] border border-slate-800 rounded-lg p-4 text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
              {herokuCliSnippet}
            </pre>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div className="bg-[#090b0e] border border-slate-800 rounded-lg p-3.5 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-[11px] text-slate-400 leading-relaxed">
                <span className="text-slate-200 font-medium block">Long-Lived Sessions</span>
                Export your <code className="text-slate-300">SESSION_ID</code> after pairing and paste it into Heroku Config Vars so daily restarts keep your bot online.
              </div>
            </div>
            <div className="bg-[#090b0e] border border-slate-800 rounded-lg p-3.5 flex items-start gap-2.5">
              <KeyRound className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-[11px] text-slate-400 leading-relaxed">
                <span className="text-slate-200 font-medium block">24/7 Keep-Alive</span>
                Point UptimeRobot at <code className="text-slate-300">{keepAliveUrl}/health</code> every 5–10 minutes to prevent Eco dyno sleep.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Config Vars Matrix */}
      <div className="bg-[#11141a] border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Heroku Config Vars Reference
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Copy individual values into Heroku Settings &rarr; Config Vars.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            Add an ffmpeg buildpack if needed for native .asticker Sound Stickers
          </span>
        </div>

        <div className="divide-y divide-slate-800/70">
          {configVars.map((row) => {
            const isPlaceholder = row.value.startsWith('<');
            return (
              <div
                key={row.key}
                className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#0d1016] transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 min-w-0">
                  <code className="text-xs font-mono font-semibold text-emerald-400 w-40 shrink-0">
                    {row.key}
                  </code>
                  <span
                    className={`text-xs font-mono truncate max-w-md ${
                      isPlaceholder ? 'text-slate-500 italic' : 'text-slate-200'
                    }`}
                  >
                    {row.value}
                  </span>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <span className="text-[11px] text-slate-500">{row.note}</span>
                  {!isPlaceholder ? (
                    <button
                      type="button"
                      onClick={() => copyText(row.key, row.value)}
                      className="px-2.5 py-1 bg-[#090b0e] hover:bg-slate-800 border border-slate-800 text-slate-300 text-[11px] font-medium rounded-md flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      {copiedId === row.key ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy
                        </>
                      )}
                    </button>
                  ) : (
                    <span className="text-[11px] font-mono text-slate-600 px-2.5 py-1">
                      Set manually
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
