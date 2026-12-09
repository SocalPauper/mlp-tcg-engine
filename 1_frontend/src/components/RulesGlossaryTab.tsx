import React, { useState, useMemo } from 'react';
import './RulesGlossaryTab.css';

type ChapterId = 'BASICS' | 'ZONES' | 'KEYWORDS' | 'MECHANICS' | 'COMBAT' | 'INDEX';

interface TomeEntry {
  id: string;
  term: string;
  chapter: Exclude<ChapterId, 'INDEX'>;
  badge: string;
  summary: string;
  details: string;
  rulingNote?: string;
  example?: string;
}

const TOME_ENTRIES: TomeEntry[] = [
  {
    id: 'deck-construction',
    term: 'Deck Construction & Setup',
    chapter: 'BASICS',
    badge: 'Core Rule',
    summary: '1 Mane Character, 4 Story Cards (Stages I–IV), up to 15 Scenes, and up to 50 Main Deck cards.',
    details:
      'Before the match begins, place your Mane Character face-up and stack your 4 Story Cards in Stage order (I → IV). Shuffle your Main Deck and place the top 4 cards face-down beneath your 4 Story Stages as secret Plans. Draw 5 cards for your opening Hand (you may take 1 mulligan), then deal opening Scenes from your Scene Deck into your Scene Area.',
    rulingNote:
      'First-Turn Balance: The first player places their opening face-down Scene during setup, skips their Turn 1 Draw, and skips their Turn 1 Contact Phase.',
  },
  {
    id: 'harmony-cost',
    term: 'Force of Harmony & Tapping Scenes',
    chapter: 'BASICS',
    badge: 'Resource Rule',
    summary: 'Tap (exhaust) untapped Scenes equal to a card’s Force of Harmony cost to play it.',
    details:
      'Every Character, Item, and Event has a Force of Harmony cost. To play a card from your Hand, tap that many untapped Scenes in your Scene Area. Both face-up and face-down untapped Scenes can be tapped to pay Harmony costs, and exact Harmony is spent per card played.',
    example:
      'Playing a 3-cost Character taps 3 untapped Scenes in your Scene Area, prioritizing matching/wildcard Scenes first.',
  },
  {
    id: 'elements-and-variants',
    term: 'Type Marks, Rarities & Shining Variants',
    chapter: 'BASICS',
    badge: 'Card Anatomy',
    summary: 'Elements of Harmony + Everyday, rarities (RR, CR, GR, SR, SPR, ER, U, C, TK), and ※ / -S / D / N variants.',
    details:
      'Cards carry an Element of Harmony (Magic, Honesty, Kindness, Laughter, Generosity, Loyalty) or Everyday, traits/keywords, and rarity codes including RR (Mane Character), SPR (Item/Event), ER (Scene), and TK (Token). Shining chase versions use ※ / -S, and Scene cards may also have Day (D) or Night (N) variants.',
    rulingNote:
      'Copy limits count cards by their canonical base ID (ignoring ※ and -S), while Everyday cards have no standard playset cap.',
  },
  {
    id: 'victory-conditions',
    term: 'How to Win the Match & Deck Out',
    chapter: 'BASICS',
    badge: 'Victory & Loss',
    summary: 'Complete Story Stage IV via Breakthrough to win, or win if your Rival cannot draw from an empty Main Deck.',
    details:
      'Advancing to Story Stage IV through an uncontested lane Breakthrough wins the match (subject to any opposing unrevealed Plan lock). A player also loses immediately if they are required to draw from an empty Main Deck (Deck Out).',
  },
  {
    id: 'adventure-area',
    term: 'Adventure Area & Duplicate Characters',
    chapter: 'ZONES',
    badge: 'Zone Rule',
    summary: '3 lanes (Left, Center, Right), 1 Character per lane, and multiple copies of the same Character are allowed.',
    details:
      'Your Adventure Area has three lanes: Left, Center, and Right. You may deploy multiple copies of the same Character across your lanes. Playing a Character into a lane that already has a Character sends the existing Character (and its attached Items/Presents) to the Retirement Area and triggers Farewell.',
  },
  {
    id: 'items-adorn',
    term: 'Adorning Items & Adorn Restrictions',
    chapter: 'ZONES',
    badge: 'Card Type',
    summary: 'Play Items onto a Character in your Adventure Area to add Inspiration, auras, or granted Adventure abilities.',
    details:
      'Items attach to a Character in a lane and must satisfy any "Only Adorn" restriction on the card. Replacing an Item on a Character sends the previous Item to the Retirement Area.',
  },
  {
    id: 'retire-vs-remove',
    term: 'Retirement Area vs. Removed',
    chapter: 'ZONES',
    badge: 'Zone Rule',
    summary: 'Retired cards go to the Retirement Area and trigger Farewell; Removed cards leave play without Farewell.',
    details:
      'When a Character retires from Contact, card effects, or slot replacement, it moves to the Retirement Area and triggers Farewell effects unless prevented by a protection/shield effect (such as an Item moving to Retirement instead).',
  },
  {
    id: 'kw-appear',
    term: 'Appear',
    chapter: 'KEYWORDS',
    badge: 'Trigger Keyword',
    summary: 'Triggers when a Character enters a lane in your Adventure Area.',
    details:
      'When a Character is played or deployed into your Adventure Area, its Appear ability queues and resolves along with any compound clauses or board watchers.',
  },
  {
    id: 'kw-farewell',
    term: 'Farewell',
    chapter: 'KEYWORDS',
    badge: 'Trigger Keyword',
    summary: 'Triggers when a Character retires from the Adventure Area to the Retirement Area.',
    details:
      'Farewell abilities trigger when a Character is sent to the Retirement Area, resolving their effects in order.',
  },
  {
    id: 'kw-adventure',
    term: 'Adventure',
    chapter: 'KEYWORDS',
    badge: 'Field Keyword',
    summary: 'Activated tap abilities, continuous passives, or end-of-turn delayed triggers on Characters/Items.',
    details:
      'Adventure abilities can be activated tap abilities (such as "Adventure: Tap:"), continuous conditions while in play, or scheduled delayed triggers that resolve during the End Phase.',
  },
  {
    id: 'kw-preplan',
    term: 'Pre-Plan',
    chapter: 'KEYWORDS',
    badge: 'Plan Keyword',
    summary: 'Triggers when a face-down Plan card in the Story Area is revealed by Intervening.',
    details:
      'When an opponent chooses to Intervene your face-down Plan during a Breakthrough, the Plan card is revealed, any Pre-Plan trigger resolves, and the card moves to Retirement or Hand as specified.',
  },
  {
    id: 'kw-inspo-boost',
    term: 'Inspo Boost & Multi-Scene Contact Boosts',
    chapter: 'KEYWORDS',
    badge: 'Scene Keyword',
    summary: 'Flip eligible face-up Scenes face-down during Contact to boost your active Character’s Inspiration.',
    details:
      'During a contested lane Contact, you can flip as many eligible face-up Scenes face-down as you choose during your boost window for that lane contact, adding each Scene’s Inspiration boost before passing once to the other player.',
    rulingNote:
      'Turning a Scene face-down during a boost changes its face-up/face-down state; it can still be tapped for Harmony and can be turned face-up again by effects that target face-down Scenes.',
  },
  {
    id: 'kw-switch-positions',
    term: 'Switch Positions',
    chapter: 'KEYWORDS',
    badge: 'Movement Keyword',
    summary: 'Swap two Characters between lanes in an Adventure Area, keeping their state intact.',
    details:
      'When two Characters switch positions between lanes, they keep their attached Items, Treats, Presents, Inspiration boosts, and tapped/untapped status.',
  },
  {
    id: 'mech-treat',
    term: 'Treat for you! & Treat Counters',
    chapter: 'MECHANICS',
    badge: 'BP03 Mechanic',
    summary: 'Place Treat counters onto Characters and track whether a Character currently has or has had a Treat.',
    details:
      'Effects with "Treat for you!" place Treat counters onto target Characters and mark that Character as having had a Treat (`hadTreat`), unlocking conditional buffs, removal costs, or scaling effects.',
  },
  {
    id: 'mech-deliver-present',
    term: 'Deliver Present',
    chapter: 'MECHANICS',
    badge: 'BP04 Mechanic',
    summary: 'Place the top card of your Main Deck onto a Character as a Present.',
    details:
      'Deliver Present moves the top card of your Main Deck onto a target Character as a Present and records that the Character has received a Present (`hadPresent`).',
  },
  {
    id: 'mech-unwrap-present',
    term: 'Unwrap Present',
    chapter: 'MECHANICS',
    badge: 'BP04 Mechanic',
    summary: 'Move a Present from a Character to the Retirement Area and trigger unwrap watchers.',
    details:
      'Unwrapping a Present sends that Present card to the Retirement Area and triggers any abilities that activate when a Present is opened or unwrapped.',
  },
  {
    id: 'contact-order',
    term: 'Contact Phase & Lane Order',
    chapter: 'COMBAT',
    badge: 'Contact Phase',
    summary: 'Resolve occupied lanes sequentially (Left → Center → Right) during Contact.',
    details:
      'Entering the Contact Phase steps through your lanes with Characters that have not yet acted this turn, resolving either a contested Contact against an opposing Character or an uncontested Breakthrough.',
  },
  {
    id: 'contested-clash',
    term: 'Contested Contact & Total Inspiration',
    chapter: 'COMBAT',
    badge: 'Contact Phase',
    summary: 'Compare total Inspiration (base + passives + items + auras + buffs/debuffs + boosts).',
    details:
      'After both players finish their boost decision for the lane, compare total Inspiration: the lower-Inspiration Character retires, and on a tie both Characters retire unless protected by a shield/effect.',
  },
  {
    id: 'breakthrough-choice',
    term: 'Breakthrough: Progress Story vs. Intervene Plan',
    chapter: 'COMBAT',
    badge: 'Breakthrough',
    summary: 'When the opposing lane is empty, advance your Story Stage or Intervene your Rival’s Plan.',
    details:
      'An uncontested lane lets you choose Progress Story (subject to the Story Lock rule if the Rival’s corresponding Plan at that stage is still face-down) or Intervene Plan to reveal the Rival’s next face-down Plan.',
  },
  {
    id: 'end-phase-limits',
    term: 'End Phase Triggers & 10-Card Hand Limit',
    chapter: 'COMBAT',
    badge: 'End Phase',
    summary: 'Resolve end-of-turn triggers, enforce the 10-card hand limit, and clear temporary modifiers.',
    details:
      'During the End Phase, matching delayed triggers resolve first, any hand exceeding 10 cards discards down to 10 into the Retirement Area, temporary Inspiration boosts/debuffs and turn flags clear, and the next turn begins.',
  },
];

const CHAPTERS: { id: ChapterId; label: string; icon: string; ribbonClass: string }[] = [
  { id: 'BASICS', label: 'I. Turn & Basics', icon: '✨', ribbonClass: 'ribbon-magic' },
  { id: 'ZONES', label: 'II. Zones & Cards', icon: '🏰', ribbonClass: 'ribbon-honesty' },
  { id: 'KEYWORDS', label: 'III. Keywords', icon: '📜', ribbonClass: 'ribbon-kindness' },
  { id: 'MECHANICS', label: 'IV. Set Mechanics', icon: '🎁', ribbonClass: 'ribbon-laughter' },
  { id: 'COMBAT', label: 'V. Contact & Story', icon: '⚔️', ribbonClass: 'ribbon-loyalty' },
  { id: 'INDEX', label: 'Arcane Index', icon: '🔍', ribbonClass: 'ribbon-generosity' },
];

const TURN_STEPS = [
  {
    step: '1. Ready & Untap',
    detail: 'Untap all tapped Scenes in your Scene Area and all tapped Characters in your Adventure Area, and reset once-per-turn Mane abilities.',
  },
  {
    step: '2. Draw & Scene Flip',
    detail: 'Draw 1 card from your Main Deck and flip 1 Scene from your Scene Deck into your Scene Area (skipped on Turn 1 for the starting player).',
  },
  {
    step: '3. Main Phase',
    detail: 'Play Characters, adorn Items, use Events, and activate Mane Character or Adventure abilities.',
  },
  {
    step: '4. Contact Phase',
    detail: 'Resolve occupied lanes in order for contested Contact (with Scene Inspiration Boosts) or uncontested Breakthrough (Progress Story or Intervene Plan).',
  },
  {
    step: '5. End Phase',
    detail: 'Resolve end-of-turn triggers, discard down to 10 cards in Hand if needed, clear temporary turn modifiers, and pass the turn.',
  },
];

export const RulesGlossaryTab: React.FC = () => {
  const [activeChapter, setActiveChapter] = useState<ChapterId>('BASICS');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEntryId, setSelectedEntryId] = useState<string>(TOME_ENTRIES[0].id);
  const [activeTurnStep, setActiveTurnStep] = useState<number>(2);

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return TOME_ENTRIES.filter(
        (e) =>
          e.term.toLowerCase().includes(q) ||
          e.summary.toLowerCase().includes(q) ||
          e.details.toLowerCase().includes(q) ||
          e.badge.toLowerCase().includes(q)
      );
    }
    if (activeChapter === 'INDEX') return TOME_ENTRIES;
    return TOME_ENTRIES.filter((e) => e.chapter === activeChapter);
  }, [activeChapter, searchQuery]);

  const activeEntry = useMemo(() => {
    return (
      visibleEntries.find((e) => e.id === selectedEntryId) ||
      visibleEntries[0] ||
      TOME_ENTRIES[0]
    );
  }, [visibleEntries, selectedEntryId]);

  const handleSelectChapter = (chapterId: ChapterId) => {
    setActiveChapter(chapterId);
    setSearchQuery('');
    const firstInChapter =
      chapterId === 'INDEX'
        ? TOME_ENTRIES[0]
        : TOME_ENTRIES.find((e) => e.chapter === chapterId);
    if (firstInChapter) {
      setSelectedEntryId(firstInChapter.id);
    }
  };

  const currentChapterIdx = CHAPTERS.findIndex((c) => c.id === activeChapter);

  return (
    <div className="storybook-stage">
      <div className="storybook-ribbons">
        {CHAPTERS.map((chap) => (
          <button
            key={chap.id}
            className={`ribbon-bookmark ${chap.ribbonClass} ${
              activeChapter === chap.id && !searchQuery ? 'active' : ''
            }`}
            onClick={() => handleSelectChapter(chap.id)}
          >
            <span>{chap.icon}</span>
            <span>{chap.label}</span>
          </button>
        ))}
      </div>

      <div className="storybook-cover">
        <div className="storybook-spread">
          <div className="storybook-page storybook-page-left page-animate-in" key={`L-${activeChapter}-${searchQuery}`}>
            <div>
              <div className="chapter-kicker">
                {searchQuery
                  ? 'Arcane Search Results'
                  : CHAPTERS[currentChapterIdx]?.label || 'Compendium'}
              </div>
              <h2 className="chapter-title">
                {searchQuery ? 'Searching the Tome' : 'The Elements of Harmony Rules'}
              </h2>

              <div className="arcane-search-box">
                <input
                  type="text"
                  className="arcane-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search rules, keywords, or mechanics (e.g., Present, Treat, Harmony)..."
                />
                {searchQuery && (
                  <button
                    className="arcane-search-clear"
                    onClick={() => setSearchQuery('')}
                    title="Clear search"
                  >
                    ×
                  </button>
                )}
              </div>

              {visibleEntries.length === 0 ? (
                <p className="storybook-prose">
                  No pages in the royal archives matched <strong>&quot;{searchQuery}&quot;</strong>. Try searching for{' '}
                  <em>Present</em>, <em>Treat</em>, <em>Pre-Plan</em>, or <em>Breakthrough</em>.
                </p>
              ) : (
                <div className="tome-entry-list">
                  {visibleEntries.map((entry) => (
                    <button
                      key={entry.id}
                      className={`tome-entry-btn ${activeEntry?.id === entry.id ? 'selected' : ''}`}
                      onClick={() => setSelectedEntryId(entry.id)}
                    >
                      <div className="tome-entry-header">
                        <span className="tome-entry-term">{entry.term}</span>
                        <span className="tome-entry-badge">{entry.badge}</span>
                      </div>
                      <p className="tome-entry-preview">{entry.summary}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="storybook-footer">
              <button
                className="page-turn-btn"
                disabled={currentChapterIdx <= 0}
                onClick={() => handleSelectChapter(CHAPTERS[currentChapterIdx - 1].id)}
              >
                ← Previous Chapter
              </button>
              <span>Page {currentChapterIdx * 2 + 1}</span>
            </div>
          </div>

          <div className="storybook-page storybook-page-right page-animate-in" key={`R-${activeEntry?.id}`}>
            <div>
              <div className="chapter-kicker">Illuminated Ruling</div>
              <h2 className="chapter-title">{activeEntry.term}</h2>

              <div className="illuminated-scroll-box">
                <h3>
                  <span>✨</span> {activeEntry.summary}
                </h3>
                <p className="storybook-prose drop-cap" style={{ marginBottom: 0 }}>
                  {activeEntry.details}
                </p>

                {activeEntry.rulingNote && (
                  <div className="ruling-callout">
                    <strong>⚖️ Official Judge Ruling:</strong> {activeEntry.rulingNote}
                  </div>
                )}

                {activeEntry.example && (
                  <div className="example-callout">
                    <strong>📖 Gameplay Example:</strong> {activeEntry.example}
                  </div>
                )}
              </div>

              <div>
                <div className="chapter-kicker" style={{ marginBottom: '6px' }}>
                  Interactive Turn Flow (Click a Phase)
                </div>
                <div className="turn-stepper-grid">
                  {TURN_STEPS.map((item, idx) => (
                    <div
                      key={item.step}
                      className={`turn-step-card ${activeTurnStep === idx ? 'active' : ''}`}
                      onClick={() => setActiveTurnStep(idx)}
                    >
                      <div className="turn-step-title">
                        <span>{item.step}</span>
                        <span>{activeTurnStep === idx ? '▾' : '▸'}</span>
                      </div>
                      {activeTurnStep === idx && (
                        <p className="turn-step-desc">{item.detail}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="storybook-footer">
              <span>Page {currentChapterIdx * 2 + 2}</span>
              <button
                className="page-turn-btn"
                disabled={currentChapterIdx >= CHAPTERS.length - 1}
                onClick={() => handleSelectChapter(CHAPTERS[currentChapterIdx + 1].id)}
              >
                Next Chapter →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RulesGlossaryTab;