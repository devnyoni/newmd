import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Search, Send } from 'lucide-react';
import {
  BOT_CONFIG,
  COMMAND_CATEGORIES,
  type CommandCategory,
  buildMenuText,
  toSmallCaps,
} from '../../shared/botData';

interface MenuAndSimulatorProps {
  selectedPhone?: string | null;
  serverUptimeMs: number;
}

const QUICK_TESTS = [
  '.menu',
  '.ping',
  '.alive',
  '.owner',
  '.ai What can XERO-MD do?',
  '.font1 XERO-MD',
  '.gpass 16',
  '.wthr Dar es Salaam',
];

export const MenuAndSimulator: React.FC<MenuAndSimulatorProps> = ({
  selectedPhone,
  serverUptimeMs,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'whatsapp'>('whatsapp');
  const [copiedMenu, setCopiedMenu] = useState(false);

  const [simInput, setSimInput] = useState('.menu');
  const [simOutput, setSimOutput] = useState<string>(() =>
    buildMenuText({
      botName: BOT_CONFIG.botName,
      ownerNumber: BOT_CONFIG.ownerNumber,
      prefix: BOT_CONFIG.prefix,
      mode: BOT_CONFIG.mode,
      runtimeMs: serverUptimeMs,
    })
  );
  const [simImage, setSimImage] = useState<string | null>(BOT_CONFIG.botImage);
  const [simLoading, setSimLoading] = useState(false);

  const [liveCategories, setLiveCategories] = useState<CommandCategory[]>(COMMAND_CATEGORIES);
  const [liveTotalCommands, setLiveTotalCommands] = useState<number>(BOT_CONFIG.totalCommands);

  useEffect(() => {
    let active = true;
    fetch('/api/menu')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { categories?: CommandCategory[]; totalCommands?: number } | null) => {
        if (!active || !data?.categories?.length) return;
        setLiveCategories(data.categories);
        if (typeof data.totalCommands === 'number') setLiveTotalCommands(data.totalCommands);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return liveCategories.filter(
      (cat) => selectedCategory === 'ALL' || cat.name === selectedCategory
    )
      .map((cat) => ({
        name: cat.name,
        commands: q
          ? cat.commands.filter((cmd) => cmd.toLowerCase().includes(q))
          : cat.commands,
      }))
      .filter((cat) => cat.commands.length > 0);
  }, [liveCategories, selectedCategory, searchQuery]);

  const formattedMenuPreview = useMemo(() => {
    return buildMenuText({
      botName: BOT_CONFIG.botName,
      ownerNumber: BOT_CONFIG.ownerNumber,
      prefix: BOT_CONFIG.prefix,
      mode: BOT_CONFIG.mode,
      runtimeMs: serverUptimeMs,
      categoryFilter: selectedCategory === 'ALL' ? undefined : selectedCategory,
      categories: liveCategories,
    });
  }, [liveCategories, selectedCategory, serverUptimeMs]);

  const handleCopyMenu = () => {
    navigator.clipboard.writeText(formattedMenuPreview);
    setCopiedMenu(true);
    setTimeout(() => setCopiedMenu(false), 2000);
  };

  const runSimulation = async (commandText: string) => {
    setSimInput(commandText);
    setSimLoading(true);
    try {
      const res = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: commandText, phone: selectedPhone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Simulation failed');
      setSimOutput(data.reply?.text || '');
      setSimImage(data.reply?.imageUrl || null);
    } catch (err: unknown) {
      setSimOutput(err instanceof Error ? err.message : 'Error running command');
      setSimImage(null);
    } finally {
      setSimLoading(false);
    }
  };

  return (
    <section id="menu" className="py-12 border-b border-slate-800/80">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-50">
            Command Menu &amp; Live Tester
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Browse all {liveTotalCommands} commands across {liveCategories.length} categories or test responses directly.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#11141a] border border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setViewMode('whatsapp')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'whatsapp'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            WhatsApp Menu Style
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Interactive Grid
          </button>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="flex flex-wrap items-center gap-2 mb-6">
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (e.target.value && viewMode !== 'grid') setViewMode('grid');
            }}
            placeholder="Search commands (e.g. gpt4o, vv)"
            className="w-full bg-[#11141a] border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-lg pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedCategory === 'ALL'
                ? 'bg-emerald-500 border-emerald-500 text-slate-950'
                : 'bg-[#11141a] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            ALL ({liveTotalCommands})
          </button>
          {liveCategories.map((cat) => (
            <button
              key={cat.name}
              type="button"
              onClick={() => setSelectedCategory(cat.name)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === cat.name
                  ? 'bg-emerald-500 border-emerald-500 text-slate-950'
                  : 'bg-[#11141a] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Menu Viewer */}
        <div className="lg:col-span-6 bg-[#11141a] border border-slate-800 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-3 pb-3 mb-4 border-b border-slate-800/80">
            <span className="text-sm font-semibold text-slate-100">
              {viewMode === 'whatsapp' ? 'Exact WhatsApp Menu Output' : 'Command Index'}
            </span>
            <button
              type="button"
              onClick={handleCopyMenu}
              className="px-3 py-1.5 bg-[#090b0e] hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedMenu ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Copied Menu
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Menu
                </>
              )}
            </button>
          </div>

          {viewMode === 'whatsapp' ? (
            <pre className="flex-1 max-h-[520px] overflow-y-auto bg-[#090b0e] border border-slate-800 rounded-lg p-4 text-xs font-mono text-slate-200 whitespace-pre-wrap leading-relaxed">
              {formattedMenuPreview}
            </pre>
          ) : (
            <div className="flex-1 max-h-[520px] overflow-y-auto space-y-5 pr-1">
              {filteredCategories.map((cat) => (
                <div key={cat.name}>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-semibold tracking-wide text-emerald-400">
                      {cat.name}
                    </h3>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {cat.commands.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {cat.commands.map((cmd, idx) => (
                      <button
                        key={`${cat.name}-${cmd}-${idx}`}
                        type="button"
                        onClick={() => runSimulation(`.${cmd}`)}
                        className="text-left px-2.5 py-1.5 bg-[#090b0e] hover:border-emerald-500/50 border border-slate-800/90 rounded-md text-xs font-mono text-slate-300 hover:text-emerald-300 truncate transition-colors cursor-pointer"
                        title={`Test .${cmd}`}
                      >
                        .{toSmallCaps(cmd)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {filteredCategories.length === 0 && (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No commands match "{searchQuery}".
                </p>
              )}
            </div>
          )}
        </div>

        {/* Right: Live Command Tester */}
        <div className="lg:col-span-6 bg-[#11141a] border border-slate-800 rounded-xl p-5 flex flex-col">
          <div className="pb-3 mb-4 border-b border-slate-800/80">
            <h3 className="text-sm font-semibold text-slate-100">
              Interactive Bot Response Tester
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Execute any command against the live server handler before messaging on WhatsApp.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 mb-4">
            {QUICK_TESTS.map((qt) => (
              <button
                key={qt}
                type="button"
                onClick={() => runSimulation(qt)}
                className="px-2.5 py-1 text-xs font-mono bg-[#090b0e] hover:bg-slate-800 border border-slate-800 text-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {qt}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSimulation(simInput);
            }}
            className="flex gap-2 mb-4"
          >
            <input
              type="text"
              value={simInput}
              onChange={(e) => setSimInput(e.target.value)}
              placeholder=".ai Write a short Swahili greeting"
              className="flex-1 bg-[#090b0e] border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-lg px-3.5 py-2 text-xs font-mono text-slate-100"
            />
            <button
              type="submit"
              disabled={simLoading}
              className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-semibold text-xs rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {simLoading ? 'Running...' : 'Run'}
            </button>
          </form>

          <div className="flex-1 max-h-[380px] overflow-y-auto bg-[#090b0e] border border-slate-800 rounded-lg p-4 space-y-3">
            {simImage && (
              <img
                src={simImage}
                alt="Bot Reply Media"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
                className="w-40 h-28 object-cover rounded-lg border border-slate-800"
              />
            )}
            <pre className="text-xs font-mono text-slate-200 whitespace-pre-wrap leading-relaxed">
              {simOutput}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
};
