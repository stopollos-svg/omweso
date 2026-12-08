import React, { useState } from 'react';
import { ExternalLink, PlayCircle } from 'lucide-react';

interface RuleTab {
  id: string;
  label: string;
  title: string;
  summary: string;
  keyPoint: string;
  diagramType: 'flow' | 'relay' | 'capture' | 'reverse';
}

const RULE_TABS: RuleTab[] = [
  {
    id: 'flow',
    label: '01. Territory & Flow',
    title: 'Counter-clockwise sowing inside your two rows',
    summary:
      'Each player controls 16 pits arranged in two rows of eight (an inner front row and an outer back row). Every turn begins by scooping all seeds from any pit on your side containing at least two seeds, then dropping them one by one counter-clockwise around your own territory.',
    keyPoint: 'Single seeds cannot initiate a move — if every pit on your side has 0 or 1 seed, the game ends.',
    diagramType: 'flow',
  },
  {
    id: 'relay',
    label: '02. Multi-Lap Relay',
    title: 'Keep sowing whenever your last seed finds company',
    summary:
      'If the final seed of your hand drops into a pit that already contains one or more seeds (and no capture is triggered), scoop up all seeds in that pit and continue sowing counter-clockwise. A single turn can chain across multiple laps until your final seed lands in an empty pit.',
    keyPoint: 'Empty pits end the turn cleanly, allowing your opponent to respond.',
    diagramType: 'relay',
  },
  {
    id: 'capture',
    label: '03. Column Capture',
    title: 'Strike across the center seam from your inner row',
    summary:
      'When your final seed lands in an occupied pit on your inner (front) row, and both of your opponent’s pits directly opposite in that same column hold at least one seed, you capture all seeds from both enemy pits.',
    keyPoint:
      'In authentic Ugandan Omweso, captured seeds are not set aside — you immediately sow them starting after the pit where that capturing lap began.',
    diagramType: 'capture',
  },
  {
    id: 'reverse',
    label: '04. Reverse & Victory',
    title: 'Okutebuka reverse captures & instant knockouts',
    summary:
      'From any of your four leftmost pits (A–B for South, G–H for North), you may sow clockwise if and only if that lap achieves a direct capture; re-entered seeds resume counter-clockwise sowing. A game ends when an opponent has no pits with 2+ seeds, via Emitwe-Ebiri (capturing both end columns A and H in one turn), or via Akakyala in tournament mode.',
    keyPoint: 'Look for the orange ↺ indicator on your four leftmost pits whenever a direct reverse capture is open.',
    diagramType: 'reverse',
  },
];

function RuleDiagram({ type }: { type: RuleTab['diagramType'] }) {
  return (
    <div className="mt-5 rounded-xl bg-[#16100C] border border-amber-200/10 p-4">
      <div className="grid grid-cols-4 gap-2 max-w-md">
        {type === 'flow' && (
          <>
            <div className="col-span-4 text-[11px] font-mono text-stone-400 mb-1">
              Your 2×8 Circuit (Counter-Clockwise)
            </div>
            {['←', '←', '←', '↙'].map((arrow, i) => (
              <div
                key={`top-${i}`}
                className="h-10 rounded-lg bg-[#291B12] border border-amber-200/15 flex items-center justify-center font-mono text-sm text-amber-300"
              >
                {arrow}
              </div>
            ))}
            {['→', '→', '→', '↗'].map((arrow, i) => (
              <div
                key={`bot-${i}`}
                className="h-10 rounded-lg bg-[#291B12] border border-amber-200/15 flex items-center justify-center font-mono text-sm text-amber-300"
              >
                {arrow}
              </div>
            ))}
          </>
        )}

        {type === 'relay' && (
          <>
            <div className="col-span-4 text-[11px] font-mono text-stone-400 mb-1">
              Last seed lands on occupied pit → Scoop & continue
            </div>
            <div className="h-10 rounded-lg bg-[#291B12] border border-amber-200/15 flex items-center justify-center font-mono text-xs text-stone-400 tabular-nums">
              Start (3)
            </div>
            <div className="h-10 rounded-lg bg-[#291B12] border border-amber-200/15 flex items-center justify-center font-mono text-xs text-stone-300 tabular-nums">
              +1
            </div>
            <div className="h-10 rounded-lg bg-[#291B12] border border-amber-200/15 flex items-center justify-center font-mono text-xs text-stone-300 tabular-nums">
              +1
            </div>
            <div className="h-10 rounded-lg bg-amber-500/20 border border-amber-400/50 flex items-center justify-center font-mono text-xs text-amber-200 tabular-nums">
              Scoop (4)
            </div>
          </>
        )}

        {type === 'capture' && (
          <>
            <div className="col-span-4 text-[11px] font-mono text-stone-400 mb-1">
              Occupied inner landing captures both opposing pits
            </div>
            <div className="h-10 rounded-lg bg-emerald-950/60 border border-emerald-400/50 flex items-center justify-center font-mono text-xs text-emerald-300 tabular-nums">
              Opp Out (3)
            </div>
            <div className="h-10 rounded-lg bg-[#291B12] border border-amber-200/10 flex items-center justify-center font-mono text-xs text-stone-500">
              ·
            </div>
            <div className="h-10 rounded-lg bg-[#291B12] border border-amber-200/10 flex items-center justify-center font-mono text-xs text-stone-500">
              ·
            </div>
            <div className="h-10 rounded-lg bg-[#291B12] border border-amber-200/10 flex items-center justify-center font-mono text-xs text-stone-500">
              ·
            </div>
            <div className="h-10 rounded-lg bg-emerald-950/60 border border-emerald-400/50 flex items-center justify-center font-mono text-xs text-emerald-300 tabular-nums">
              Opp In (2)
            </div>
            <div className="col-span-3 flex items-center pl-2 text-xs text-emerald-300 font-mono">
              ↑ Captured +5 seeds → re-sow from lap start
            </div>
            <div className="h-10 rounded-lg bg-amber-500/20 border border-amber-400/60 flex items-center justify-center font-mono text-xs text-amber-200 tabular-nums">
              You In (2)
            </div>
            <div className="col-span-3" />
          </>
        )}

        {type === 'reverse' && (
          <>
            <div className="col-span-4 text-[11px] font-mono text-stone-400 mb-1">
              Four leftmost pits (Cols A & B for South) reverse clockwise to capture
            </div>
            <div className="h-10 rounded-lg bg-orange-500/20 border border-orange-400/50 flex items-center justify-center font-mono text-xs text-orange-200">
              A3 ↺
            </div>
            <div className="h-10 rounded-lg bg-orange-500/20 border border-orange-400/50 flex items-center justify-center font-mono text-xs text-orange-200">
              B3 ↺
            </div>
            <div className="h-10 rounded-lg bg-[#291B12] border border-amber-200/15 flex items-center justify-center font-mono text-xs text-stone-400">
              C–H
            </div>
            <div className="h-10 rounded-lg bg-[#291B12] border border-amber-200/15 flex items-center justify-center font-mono text-xs text-stone-400">
              CCW
            </div>
            <div className="h-10 rounded-lg bg-orange-500/20 border border-orange-400/50 flex items-center justify-center font-mono text-xs text-orange-200">
              A4 ↺
            </div>
            <div className="h-10 rounded-lg bg-orange-500/20 border border-orange-400/50 flex items-center justify-center font-mono text-xs text-orange-200">
              B4 ↺
            </div>
            <div className="col-span-2 flex items-center pl-2 text-[11px] font-mono text-stone-400">
              Must capture directly
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export const RulesAndHeritage: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [activeTab, setActiveTab] = useState<string>('flow');
  const [imgFailed, setImgFailed] = useState(false);

  const currentRule = RULE_TABS.find((t) => t.id === activeTab) ?? RULE_TABS[0];

  return (
    <section
      id="rules-guide"
      className={
        compact
          ? 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch'
          : 'mt-14 pt-12 border-t border-amber-100/10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch'
      }
    >
      {/* Left: Authentic Reference Board & Video Tutorial */}
      <div id="video-heritage" className="lg:col-span-5 flex flex-col justify-between bg-[#1F1712] border border-amber-100/10 rounded-2xl p-6">
        <div>
          <p className="text-xs font-mono text-amber-300/80 mb-2">
            Craft & Reference · Uganda / East Africa
          </p>
          <h2 className="font-display text-2xl font-semibold text-[#F5EDE3] tracking-tight text-balance">
            The Four-Row Hardwood Board
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-[#C7B8A5]">
            Known as Omweso in Uganda and Igisoro in Rwanda, the game is carved from dense tropical hardwood into 32 hemispherical cups (amasa) played with 64 polished black empiki seeds.
          </p>

          <div className="mt-5 overflow-hidden rounded-xl border border-amber-100/10 bg-[#140F0C] aspect-[4/3] relative">
            {!imgFailed ? (
              <img
                src="/assets/aistudio/23232omweso_33468034.jpg"
                alt="Hand-carved hinged wooden 4x8 Omweso mancala board with glossy black empiki seeds"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#2B1B11] to-[#17100B]">
                <span className="font-display text-lg text-amber-200">Omweso 4×8 Hardwood Board</span>
                <span className="mt-1 text-xs text-stone-400">32 carved pits · 64 empiki seeds</span>
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-amber-100/10 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#C7B8A5]">
            Video Tutorial · How to Play Omweso / Igisoro
          </div>
          <a
            href="https://www.youtube.com/watch?v=sy7trSZ9Nfc"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <PlayCircle className="w-4 h-4" />
            Watch Guide on YouTube
            <ExternalLink className="w-3.5 h-3.5 opacity-75" />
          </a>
        </div>
      </div>

      {/* Right: Interactive Rules Explorer */}
      <div className="lg:col-span-7 flex flex-col justify-between bg-[#1F1712] border border-amber-100/10 rounded-2xl p-6">
        <div>
          <p className="text-xs font-mono text-amber-300/80 mb-2">
            Rules & Tactical Handbook
          </p>
          <h2 className="font-display text-2xl font-semibold text-[#F5EDE3] tracking-tight text-balance">
            Master Multi-Lap Sowing & Capturing
          </h2>

          {/* Segmented rule tabs */}
          <div
            role="tablist"
            aria-label="Omweso rules sections"
            className="mt-5 flex flex-wrap gap-1.5 p-1 bg-[#140F0C] rounded-xl border border-amber-100/10"
          >
            {RULE_TABS.map((tab) => {
              const active = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    active
                      ? 'bg-[#6E3E1E] text-[#F5EDE3] shadow-sm'
                      : 'text-[#C7B8A5] hover:text-[#F5EDE3]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="mt-6">
            <h3 className="font-display text-xl font-medium text-[#F5EDE3]">
              {currentRule.title}
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#C7B8A5]">
              {currentRule.summary}
            </p>

            <RuleDiagram type={currentRule.diagramType} />
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-amber-100/10 text-xs text-amber-200/85 leading-relaxed">
          <span className="font-semibold text-amber-300">Key rule: </span>
          {currentRule.keyPoint}
        </div>
      </div>
    </section>
  );
};
