import React, { useState, useMemo } from 'react';
import './RulesGlossaryTab.css';

type ChapterId = 'BASICS' | 'ZONES' | 'KEYWORDS' | 'MECHANICS' | 'COMBAT' | 'INDEX';

interface SampleVisual {
  label: string;
  imageUrl: string;
  caption: string;
  callouts?: { badge: string; text: string }[];
}

interface TomeEntry {
  id: string;
  term: string;
  chapter: Exclude<ChapterId, 'INDEX'>;
  badge: string;
  summary: string;
  details: string;
  rulingNote?: string;
  example?: string;
  sampleVisual?: SampleVisual;
}

const R2_CARDS = {
  maneApplejack: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-RR04.webp',
  charApplejack: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01D-U01.webp',
  itemBucket: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01D-SPR04.webp',
  eventDye: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01D-SPR01.webp',
  sceneAcres: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01-ER04.webp',
  storyStage1: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/SD01D-C06.webp',
  cardBack: 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp',
};

const TOME_ENTRIES: TomeEntry[] = [
  {
    id: 'deck-construction',
    term: 'Deck Construction & Setup',
    chapter: 'BASICS',
    badge: 'Core Rule',
    summary: '1 Mane Character, 4 Story Stages (I–IV), up to 15 Scenes, and 50 Main Deck cards.',
    details:
      'Place your Mane Character face-up and arrange your 4 Story Cards in order from Stage I to Stage IV. Shuffle your Main Deck and place the top 4 cards face-down beneath each Story Stage as secret Plans. Draw 5 cards for your opening Hand (1 optional mulligan), then place your opening Scene card into your Scene Area.',
    rulingNote:
      'First-Turn Balance: The starting player begins with 1 face-down Scene in play, skips their Turn 1 Draw, and skips their Turn 1 Contact Phase.',
    sampleVisual: {
      label: 'Opening Setup Example',
      imageUrl: R2_CARDS.maneApplejack,
      caption: 'Mane Character (Applejack • SD01-RR04) anchors your deck’s Element and Story.',
      callouts: [
        { badge: 'Mane', text: 'Sets your Element (Honesty)' },
        { badge: 'Story I–IV', text: '1 secret Plan placed under each stage' },
        { badge: 'Deck', text: '50 cards • Max 4 copies per card ID' },
      ],
    },
  },
  {
    id: 'harmony-cost',
    term: 'Force of Harmony & Paying Costs',
    chapter: 'BASICS',
    badge: 'Resource Rule',
    summary: 'Tap (exhaust) untapped Scenes equal to a card’s Force of Harmony cost to play it.',
    details:
      'Every Character, Item, and Event has a Force of Harmony cost printed in the upper corner. To play a card from your Hand, tap that many untapped Scenes in your Scene Area. Both face-up and face-down untapped Scenes can be tapped to pay Harmony costs, and exact Harmony is spent for each card.',
    example:
      'Playing Applejack (SD01D-U01, Cost 3) taps 3 untapped Scenes in your Scene Area.',
    sampleVisual: {
      label: 'Scene Area Resource Example',
      imageUrl: R2_CARDS.sceneAcres,
      caption: 'Sweet Apple Acres (SD01-ER04) provides 1 Force of Harmony when tapped.',
      callouts: [
        { badge: 'Untapped', text: 'Available to pay Harmony costs' },
        { badge: 'Face-Up', text: 'Eligible to flip face-down for Contact boosts' },
        { badge: 'Refresh', text: 'All tapped Scenes untap at the start of your turn' },
      ],
    },
  },
  {
    id: 'elements-and-variants',
    term: 'Card Anatomy, Types & Rarities',
    chapter: 'BASICS',
    badge: 'Card Anatomy',
    summary: 'Read Force of Harmony, Inspiration, Card Type, Element, and Rarity at a glance.',
    details:
      'Each card displays its Force of Harmony cost (top-left), Card Type (Character, Item, Event, Scene, Story, Mane Character), Element of Harmony (Magic, Honesty, Kindness, Laughter, Generosity, Loyalty, or Everyday), and Inspiration value for Characters during Contact. Shining variants (※ / -S) share copy limits with their base ID.',
    rulingNote:
      'Rarity tags include RR (Mane), SR (Super Rare), SPR (Item/Event), ER (Scene), U (Uncommon), C (Common), and TK (Token).',
    sampleVisual: {
      label: 'Character Anatomy',
      imageUrl: R2_CARDS.charApplejack,
      caption: 'Applejack (SD01D-U01) — Honesty Element Character.',
      callouts: [
        { badge: 'Cost: 3', text: 'Upper-left Force of Harmony' },
        { badge: 'Inspo: 4', text: 'Base Inspiration used in Contact' },
        { badge: 'Type', text: 'Character • Earth Pony' },
      ],
    },
  },
  {
    id: 'victory-conditions',
    term: 'Winning the Match & Deck Out',
    chapter: 'BASICS',
    badge: 'Victory & Loss',
    summary: 'Complete Story Stage IV via Breakthrough, or win when your Rival cannot draw.',
    details:
      'Advance through Story Stages I → IV using uncontested Breakthroughs. Promoting to Story Stage IV wins the match immediately (provided the opposing Plan at that stage does not lock progress). A player also loses immediately if required to draw from an empty Main Deck.',
    sampleVisual: {
      label: 'Story Stage Progression',
      imageUrl: R2_CARDS.storyStage1,
      caption: 'Story Stage I (SD01D-C06) — advancing triggers each stage’s bonus.',
      callouts: [
        { badge: 'Stage I–III', text: 'Grants draw, untap, or recovery effects' },
        { badge: 'Stage IV', text: 'Game Win upon promotion' },
      ],
    },
  },
  {
    id: 'adventure-area',
    term: 'Adventure Area & Duplicate Copies',
    chapter: 'ZONES',
    badge: 'Zone Rule',
    summary: '3 lanes (Left, Center, Right), 1 Character per lane; duplicates are allowed.',
    details:
      'Your Adventure Area has three lanes: Left, Center, and Right. You may have multiple copies of the same Character across different lanes. Playing a Character into an occupied lane sends the previous Character (along with attached Items/Presents) to the Retirement Area and triggers Farewell.',
    sampleVisual: {
      label: 'Character Deployment',
      imageUrl: R2_CARDS.charApplejack,
      caption: 'Each lane holds one active Character facing the opponent’s lane.',
      callouts: [
        { badge: 'Lanes', text: 'Left, Center, and Right' },
        { badge: 'Replace', text: 'Triggers Farewell on the retired Character' },
      ],
    },
  },
  {
    id: 'items-adorn',
    term: 'Adorning Items & Events',
    chapter: 'ZONES',
    badge: 'Card Types',
    summary: 'Attach Items to Characters for ongoing buffs; play Events for one-shot effects.',
    details:
      'Items attach beneath a Character in your Adventure Area and must meet any "Only adorn" restriction on the card. Replacing an Item sends the previous Item to Retirement. Events resolve immediately during your Main Phase (or legal window) and then go to the Retirement Area.',
    sampleVisual: {
      label: 'Sample Item Card',
      imageUrl: R2_CARDS.itemBucket,
      caption: 'Apple Bucket (SD01D-SPR04) — Only adorns 「Applejack」.',
      callouts: [
        { badge: 'Item', text: 'Stays attached until Character retires or Item is replaced' },
        { badge: 'Buff', text: '+3 Inspiration on your turn' },
      ],
    },
  },
  {
    id: 'retire-vs-remove',
    term: 'Retirement Area vs. Removed',
    chapter: 'ZONES',
    badge: 'Zone Rule',
    summary: 'Retired cards trigger Farewell; Removed cards leave play without Farewell.',
    details:
      'When a Character loses Contact, is replaced in its lane, or is retired by an effect, it moves to the Retirement Area and triggers Farewell unless protected by a shield or replacement effect. Cards explicitly "Removed" bypass the Retirement Area and do not trigger Farewell.',
  },
  {
    id: 'kw-appear',
    term: 'Appear',
    chapter: 'KEYWORDS',
    badge: 'Trigger',
    summary: 'Triggers immediately when a Character enters your Adventure Area.',
    details:
      'When a Character is played into a lane, its Appear ability activates. If no valid target exists in play or Retirement (for example, buffing an 「Applejack」 when none is in your Adventure Area), the effect logs as skipped and play continues normally.',
  },
  {
    id: 'kw-farewell',
    term: 'Farewell',
    chapter: 'KEYWORDS',
    badge: 'Trigger',
    summary: 'Triggers when a Character is sent to the Retirement Area.',
    details:
      'Farewell abilities trigger whenever a Character retires from Contact, replacement, or card effect. Resolve all clauses in order, including deck searches or draws.',
  },
  {
    id: 'kw-adventure',
    term: 'Adventure',
    chapter: 'KEYWORDS',
    badge: 'Field Keyword',
    summary: 'Ongoing field passives, activated tap abilities, or end-of-turn triggers.',
    details:
      'Adventure abilities apply while the Character or Item remains in play. Some are continuous passives (e.g., "+2 Inspiration while you have an untapped Scene"), while others require tapping the Character during your Main Phase.',
  },
  {
    id: 'kw-preplan',
    term: 'Pre-Plan',
    chapter: 'KEYWORDS',
    badge: 'Plan Keyword',
    summary: 'Triggers when a face-down Plan card is revealed by an Intervene.',
    details:
      'When your opponent chooses to Intervene your face-down Plan during an uncontested Breakthrough, that Plan is flipped face-up, its Pre-Plan effect resolves, and then it moves to Retirement or Hand as instructed.',
    sampleVisual: {
      label: 'Hidden Plan Card',
      imageUrl: R2_CARDS.cardBack,
      caption: 'Plans sit face-down beneath Story Stages until Intervened.',
    },
  },
  {
    id: 'kw-inspo-boost',
    term: 'Scene Inspiration Boosts',
    chapter: 'KEYWORDS',
    badge: 'Scene Keyword',
    summary: 'Flip face-up Scenes face-down during Contact to boost your Character’s Inspiration.',
    details:
      'During a contested lane Contact, you may flip any number of eligible face-up Scenes face-down during your boost window, adding each Scene’s Inspiration boost before passing priority once to your opponent.',
    rulingNote:
      'Face-down Scenes can still be tapped for Force of Harmony and can be flipped face-up again by card effects.',
  },
  {
    id: 'kw-switch-positions',
    term: 'Switch Positions',
    chapter: 'KEYWORDS',
    badge: 'Movement',
    summary: 'Swap two Characters between lanes while keeping all attachments and status.',
    details:
      'Swapped Characters carry their Items, Treats, Presents, Inspiration modifiers, and tapped/untapped state directly into their new lanes.',
  },
  {
    id: 'mech-treat',
    term: 'Treat for you! & Treat Counters',
    chapter: 'MECHANICS',
    badge: 'BP03 Mechanic',
    summary: 'Places Treat counters on Characters and records if they have had a Treat.',
    details:
      'Effects with "Treat for you!" place Treat counters onto target Characters and mark `hadTreat` for the turn or match, enabling conditional buffs and removal costs.',
  },
  {
    id: 'mech-deliver-present',
    term: 'Deliver & Unwrap Present',
    chapter: 'MECHANICS',
    badge: 'BP04 Mechanic',
    summary: 'Move the top card of your deck onto a Character as a Present, then unwrap to trigger.',
    details:
      'Deliver Present places the top card of your Main Deck onto a Character and marks `hadPresent`. Unwrap Present moves a Present to the Retirement Area and fires any unwrap watchers.',
  },
  {
    id: 'contact-order',
    term: 'Contact Phase & Lane Order',
    chapter: 'COMBAT',
    badge: 'Contact Phase',
    summary: 'Resolve occupied lanes sequentially: Left → Center → Right.',
    details:
      'During the Contact Phase, each untapped Character that has not yet acted resolves either a contested Contact against the opposing Character or an uncontested Breakthrough.',
  },
  {
    id: 'contested-clash',
    term: 'Contested Contact & Total Inspiration',
    chapter: 'COMBAT',
    badge: 'Contact Phase',
    summary: 'Compare total Inspiration (base + passives + items + buffs + Scene boosts).',
    details:
      'After both players finish their boost window, compare total Inspiration. The lower Character retires. On a tie, both Characters retire unless protected by a shield or prevention effect.',
    sampleVisual: {
      label: 'Event Buff Example',
      imageUrl: R2_CARDS.eventDye,
      caption: 'Dye Advertisement (SD01D-SPR01) grants +2 Inspiration until end of turn.',
    },
  },
  {
    id: 'breakthrough-choice',
    term: 'Breakthrough: Story vs. Intervene',
    chapter: 'COMBAT',
    badge: 'Breakthrough',
    summary: 'When the opposing lane is empty, advance your Story or reveal a Rival Plan.',
    details:
      'Choose Progress Story to advance your Stage (unless blocked by an opposing face-down Plan lock at that stage), or choose Intervene Plan to reveal your Rival’s next face-down Plan.',
  },
  {
    id: 'end-phase-limits',
    term: 'End Phase & 10-Card Hand Limit',
    chapter: 'COMBAT',
    badge: 'End Phase',
    summary: 'Resolve delayed triggers, discard down to 10 cards, and clear temporary buffs.',
    details:
      'In the End Phase, resolve any matching delayed triggers first. If your Hand has more than 10 cards, discard down to 10 into the Retirement Area. Temporary Inspiration boosts/debuffs expire and the next turn begins.',
  },
];

const CHAPTERS: { id: ChapterId; label: string; ribbonClass: string }[] = [
  { id: 'BASICS', label: 'I. Basics', ribbonClass: 'ribbon-magic' },
  { id: 'ZONES', label: 'II. Zones', ribbonClass: 'ribbon-honesty' },
  { id: 'KEYWORDS', label: 'III. Keywords', ribbonClass: 'ribbon-kindness' },
  { id: 'MECHANICS', label: 'IV. Mechanics', ribbonClass: 'ribbon-laughter' },
  { id: 'COMBAT', label: 'V. Contact', ribbonClass: 'ribbon-loyalty' },
  { id: 'INDEX', label: 'Full Index', ribbonClass: 'ribbon-generosity' },
];

const TURN_STEPS = [
  {
    step: '1. Ready & Untap',
    detail: 'Untap all tapped Scenes and Characters, and reset once-per-turn Mane abilities.',
  },
  {
    step: '2. Draw & Scene Flip',
    detail: 'Draw 1 card and flip 1 Scene from your Scene Deck (skipped on Turn 1 for the first player).',
  },
  {
    step: '3. Main Phase',
    detail: 'Play Characters, adorn Items, cast Events, and use Mane or Adventure abilities.',
  },
  {
    step: '4. Contact Phase',
    detail: 'Resolve occupied lanes (Left → Center → Right) for Contact or Breakthrough.',
  },
  {
    step: '5. End Phase',
    detail: 'Resolve End Phase triggers, discard down to 10 cards, clear temporary buffs, and pass.',
  },
];

export const RulesGlossaryTab: React.FC = () => {
  const [activeChapter, setActiveChapter] = useState<ChapterId>('BASICS');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEntryId, setSelectedEntryId] = useState<string>(TOME_ENTRIES[0].id);
  const [activeTurnStep, setActiveTurnStep] = useState<number>(2);
  const [flipDirection, setFlipDirection] = useState<'next' | 'prev'>('next');
  // Mobile single-page state so left & right pages never overlap vertically
  const [mobilePage, setMobilePage] = useState<'INDEX' | 'DETAIL'>('INDEX');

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

  const currentChapterIdx = CHAPTERS.findIndex((c) => c.id === activeChapter);

  const handleSelectChapter = (chapterId: ChapterId) => {
    const nextIdx = CHAPTERS.findIndex((c) => c.id === chapterId);
    setFlipDirection(nextIdx >= currentChapterIdx ? 'next' : 'prev');
    setActiveChapter(chapterId);
    setSearchQuery('');
    setMobilePage('INDEX');
    const firstInChapter =
      chapterId === 'INDEX'
        ? TOME_ENTRIES[0]
        : TOME_ENTRIES.find((e) => e.chapter === chapterId);
    if (firstInChapter) {
      setSelectedEntryId(firstInChapter.id);
    }
  };

  const handleSelectEntry = (entryId: string) => {
    const oldIdx = visibleEntries.findIndex((e) => e.id === activeEntry?.id);
    const newIdx = visibleEntries.findIndex((e) => e.id === entryId);
    setFlipDirection(newIdx >= oldIdx ? 'next' : 'prev');
    setSelectedEntryId(entryId);
    setMobilePage('DETAIL');
  };

  return (
    <div className="storybook-stage">
      {/* Cloth Ribbon Bookmarks */}
      <div className="storybook-ribbons" role="tablist" aria-label="Rulebook Chapters">
        {CHAPTERS.map((chap) => (
          <button
            key={chap.id}
            role="tab"
            aria-selected={activeChapter === chap.id && !searchQuery}
            className={`ribbon-bookmark ${chap.ribbonClass} ${
              activeChapter === chap.id && !searchQuery ? 'active' : ''
            }`}
            onClick={() => handleSelectChapter(chap.id)}
          >
            {chap.label}
          </button>
        ))}
      </div>

      {/* Aged Leather-Bound Storybook Cover */}
      <div className="storybook-cover">
        <div className={`storybook-spread mobile-showing-${mobilePage.toLowerCase()}`}>
          {/* LEFT PAGE: Chapter Index & Search */}
          <section
            className={`storybook-page storybook-page-left page-flip-${flipDirection}`}
            key={`L-${activeChapter}-${searchQuery}`}
          >
            <div className="page-scroll-body">
              <div className="chapter-kicker">
                {searchQuery
                  ? 'Archive Search'
                  : CHAPTERS[currentChapterIdx]?.label || 'Compendium'}
              </div>
              <h2 className="chapter-title">
                {searchQuery ? 'Matching Entries' : 'Field Guide to Harmony'}
              </h2>

              <div className="arcane-search-box">
                <input
                  type="text"
                  className="arcane-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search rules, keywords, or costs..."
                />
                {searchQuery && (
                  <button
                    className="arcane-search-clear"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                  >
                    ×
                  </button>
                )}
              </div>

              {visibleEntries.length === 0 ? (
                <p className="storybook-prose">
                  No pages matched <strong>&ldquo;{searchQuery}&rdquo;</strong>. Try{' '}
                  <em>Harmony</em>, <em>Appear</em>, <em>Breakthrough</em>, or <em>Present</em>.
                </p>
              ) : (
                <div className="tome-entry-list">
                  {visibleEntries.map((entry) => (
                    <button
                      key={entry.id}
                      className={`tome-entry-btn ${activeEntry?.id === entry.id ? 'selected' : ''}`}
                      onClick={() => handleSelectEntry(entry.id)}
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

            <footer className="storybook-footer">
              <button
                className="page-turn-btn"
                disabled={currentChapterIdx <= 0}
                onClick={() => handleSelectChapter(CHAPTERS[currentChapterIdx - 1].id)}
              >
                ← Prev
              </button>
              <span className="folio-number">p. {currentChapterIdx * 2 + 1}</span>
              <button
                className="page-turn-btn mobile-only-turn"
                onClick={() => {
                  setFlipDirection('next');
                  setMobilePage('DETAIL');
                }}
              >
                Read Page →
              </button>
            </footer>
          </section>

          {/* RIGHT PAGE: Illuminated Ruling + Sample R2 Card Plate */}
          <section
            className={`storybook-page storybook-page-right page-flip-${flipDirection}`}
            key={`R-${activeEntry?.id}`}
          >
            <div className="page-scroll-body">
              <div className="chapter-kicker">{activeEntry.badge}</div>
              <h2 className="chapter-title">{activeEntry.term}</h2>

              <div className="illuminated-scroll-box">
                <p className="entry-lead">{activeEntry.summary}</p>
                <p className="storybook-prose drop-cap">{activeEntry.details}</p>

                {activeEntry.sampleVisual && (
                  <figure className="sample-plate">
                    <img
                      src={activeEntry.sampleVisual.imageUrl}
                      alt={activeEntry.sampleVisual.label}
                      className="sample-plate-img"
                      loading="lazy"
                    />
                    <figcaption className="sample-plate-meta">
                      <div className="sample-plate-title">{activeEntry.sampleVisual.label}</div>
                      <p className="sample-plate-caption">{activeEntry.sampleVisual.caption}</p>
                      {activeEntry.sampleVisual.callouts && (
                        <ul className="sample-callout-list">
                          {activeEntry.sampleVisual.callouts.map((c) => (
                            <li key={c.badge}>
                              <span className="sample-callout-badge">{c.badge}</span>
                              <span>{c.text}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </figcaption>
                  </figure>
                )}

                {activeEntry.rulingNote && (
                  <div className="ruling-callout">
                    <strong>Judge Ruling:</strong> {activeEntry.rulingNote}
                  </div>
                )}

                {activeEntry.example && (
                  <div className="example-callout">
                    <strong>Example:</strong> {activeEntry.example}
                  </div>
                )}
              </div>

              <div>
                <div className="chapter-kicker" style={{ marginBottom: '6px' }}>
                  Turn Sequence Reference
                </div>
                <div className="turn-stepper-grid">
                  {TURN_STEPS.map((item, idx) => (
                    <button
                      type="button"
                      key={item.step}
                      className={`turn-step-card ${activeTurnStep === idx ? 'active' : ''}`}
                      onClick={() => setActiveTurnStep(idx)}
                    >
                      <div className="turn-step-title">
                        <span>{item.step}</span>
                        <span className="turn-step-caret">{activeTurnStep === idx ? '▾' : '▸'}</span>
                      </div>
                      {activeTurnStep === idx && (
                        <p className="turn-step-desc">{item.detail}</p>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <footer className="storybook-footer">
              <button
                className="page-turn-btn mobile-only-turn"
                onClick={() => {
                  setFlipDirection('prev');
                  setMobilePage('INDEX');
                }}
              >
                ← Index
              </button>
              <span className="folio-number">p. {currentChapterIdx * 2 + 2}</span>
              <button
                className="page-turn-btn"
                disabled={currentChapterIdx >= CHAPTERS.length - 1}
                onClick={() => handleSelectChapter(CHAPTERS[currentChapterIdx + 1].id)}
              >
                Next →
              </button>
            </footer>
          </section>
        </div>
      </div>
    </div>
  );
};

export default RulesGlossaryTab;