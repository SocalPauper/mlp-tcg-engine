# Kayou My Little Pony Card Game — Rules, Taxonomy & Data Model Guide

This document provides domain context for implementing, auditing, or refactoring game rules, card catalogs, deck builders, and state engines for the **Kayou My Little Pony Card Game**.

---

## 1. Official Card Types & Field Anatomy

Cards belong to distinct functional zones/types with specific printed attributes and lifecycle rules:

1. **Main Character Card**
   - **Role:** Leader / anchor identity for the deck and player state.
   - **Official Rarity:** `RR` (Ruby Rare), plus Shining (`※` / `-S`) variants.
   - **Key Fields:** `id`, `name`, `element` (Type Mark / Element of Harmony), `rarity`, `effect_text` / ability text (e.g., once-per-turn or continuous abilities).

2. **Character Card**
   - **Role:** Primary unit deployed into the **Adventure Area** (`left`, `center`, `right` lanes).
   - **Official Rarities:** `CR`, `GR`, `SR`, `U`, `C`, plus Shining (`※` / `-S`) variants.
   - **Key Fields:**
     - **Cost of Force of Harmony** (`cost`): Resource cost paid by exhausting **Scene** cards.
     - **Type Mark** (`element`): Element of Harmony (`Magic`, `Honesty`, `Kindness`, `Laughter`, `Generosity`, `Loyalty`) or neutral/everyday attribute.
     - **Inspiration** (`power`): Base power/inspiration value used in **Contact** comparisons and modified by auras, boosts, debuffs, items, and keywords.
     - **Keywords** (`traits`): Trait/keyword tags (e.g., character names, pony types, traits, or keywords).
     - **Ability** (`effect_text`): Triggered or continuous abilities (such as `Appear:`, `Farewell:`, `Adventure:`, reactive triggers, or delayed end-of-turn triggers).

3. **Item Card**
   - **Role:** Adorned onto an existing **Character Card** in a lane of the **Adventure Area**.
   - **Official Rarity:** `SPR` (Sapphire Rare), plus Shining (`※` / `-S`) variants.
   - **Key Fields:** `cost`, `element` (Type Mark), `effect_text` (may include adorn restrictions such as character/trait requirements, Inspiration bonuses, granted `Adventure:` abilities, or retirement-replacement effects).
   - **Attachment Rules:** A lane slot holds an adorned item alongside its Character. Replacing an item or retiring the Character affects attached items according to card text and zone rules.

4. **Event Card**
   - **Role:** Played from hand by paying its Force of Harmony cost to resolve immediate or scheduled effects.
   - **Official Rarity:** `SPR` (Sapphire Rare), plus Shining (`※` / `-S`) variants.
   - **Key Fields:** `cost`, `element` (Type Mark), `effect_text`.

5. **Story Card**
   - **Role:** Progression stages (`I` through `IV`, or stages `1`–`4`) stacked/tracked in the **Story Area**; reaching the final stage wins the match.
   - **Official Rarities:** `C`, `U`, `SR`, `GR`, `CR` (and Shining `※` / `-S` variants where applicable).
   - **Key Fields:** Stage order (`1`–`4`), title/subtitle, promotion/completion ability text, completion state (`isStoryCompleted`), and paired **Plan** slot state (`planCard`, `isPlanRevealed`).

6. **Scene Card**
   - **Role:** Resource and tactical support zone (**Scene Area** / **Scene Deck**). Untapped (ready/open) Scenes can be exhausted to pay Force of Harmony costs; eligible face-up Scenes with Inspiration/Inspo Boost effects can be flipped face-down during **Contact** to boost Inspiration.
   - **Official Rarities:** `ER` (Emerald Rare), plus `GR` where applicable and Shining (`※` / `-S`) variants.
   - **Key Fields:** `element` (Type Mark or `Everyday`), `effect_text`, face-up/face-down state (`isFaceUp`), exhausted/ready state (`isExhausted`), and first-turn lock state (`isLockedFaceDown`).

7. **Token (`TK`)**
   - **Role:** Non-deck or game-generated tokens/markers (such as Treats or Presents when modeled as counters/cards) and token entries (`card_type = 'Token'`, `rarity = 'TK'`), filtered out of standard deckbuilder pools.

---

## 2. Official Rarity & Variant Conventions

### Standard & Type-Specific Rarity Codes
- `CR` — Crown Rare
- `GR` — Gold Rare
- `SR` — Silver Rare
- `U` — Uncommon
- `C` — Common
- `RR` — Ruby Rare (Main Character)
- `SPR` — Sapphire Rare (Item / Event)
- `ER` — Emerald Rare (Scene)
- `TK` — Token

### Shining (`※`) & ID Normalization
- Shining chase variants are represented in official Kayou notation with a leading `※` (e.g., `※BP04-RR06`) and frequently stored in databases/IDs with a `-S` suffix (e.g., `BP04-RR06-S`).
- Scene cards may also appear with Day/Night suffixes (`D` / `N`, e.g., `SD01-ER07N`, `BP04-ER03D`) in imported lists.
- **Canonicalization:** When grouping copies for playset limits or resolving imported deck lists, normalize casing, strip leading `※` and trailing `-S` (and handle `D`/`N` variants where appropriate) while preserving the exact card ID for display, ownership checks, and foil rendering.

---

## 3. Deck Construction & Legality Rules

A standard constructed deck consists of:
- **1 Main Character**
- **4 Story Cards** (Stages 1–4)
- **Scene Deck** (up to 15 cards)
- **Main Deck** (up to 50 cards)

### Copy Limits & Element Alignment
- **Per-Card Copy Cap:** Up to 4 copies of a card by canonical/base ID (excluding `Everyday` cards, which may allow higher counts/unlimited per rules), and 1 Main Character.
- **Element / Type Mark Alignment:** Main Deck cards and filtered Scenes align with the chosen Main Character's `element` plus neutral/`Everyday` cards.
- **Wishlist / Ownership Handling:** In deck builders, cards not yet owned by the player can still be viewed or imported as **Wishlist** entries and automatically verified against the player's collection when reloaded.

---

## 4. Match Lifecycle, Phases & Combat (`Contact`)

### Pre-Game & Setup
1. Determine first player (`0` or `1`) and initialize player zones:
   - `leader` (Main Character)
   - `mainDeck`, `sceneDeck`, `storyDeck` / `storyStages` (4 stages, with face-down `planCard`s)
   - `hand`, `retirement` (Retirement Area), `sceneArea`, `adventureArea` (`left`, `center`, `right`)
2. **Mulligan:** Players decide whether to keep or mulligan their opening hand.
3. **Initial Scene Setup:** Deal opening Scenes into `sceneArea`; on Turn 1, the first player's initial locked face-down Scene enforces first-turn balance (no draw on Turn 1, no attack/Contact on Turn 1).

### Turn Phases
- **Start / Ready & Draw:** Untap/ready exhausted cards; on subsequent turns, draw from `mainDeck` (drawing from an empty `mainDeck` causes a **Deck Out** loss) and advance/flip Scenes from `sceneDeck`.
- **Main Phase:**
  - Play Characters into an open lane slot in `adventureArea` (paying Force of Harmony cost by exhausting untapped Scenes, prioritizing matching elements).
  - Adorn Items onto a Character in a lane (respecting adorn restrictions).
  - Play Events and resolve immediate or queued effects.
  - Activate Main Character abilities or eligible non-reactive Character/Item `Adventure:` abilities (exhausting the Character).
- **Contact Phase:**
  - Occupied lanes resolve sequentially in turn order (`left -> center -> right`).
  - **Contested Lane (`CONTACT_INSPIRE`):** Attacker and defender compare total **Inspiration** (base power + passives + items + auras + buffs/debuffs + active boosts). Players alternate activating eligible Scene Inspiration Boosts or passing. After consecutive passes, compare totals: higher wins; lower retires; a tie retires both (unless prevented by protection/shield effects, which may retire a shield item instead).
  - **Uncontested Lane (`BREAKTHROUGH_CHOICE`):** If the opposing lane has no Character, the attacker chooses either:
    - **Progress Story:** Advance `storyProgress` (+1 toward 4), trigger story promotion effects, and win immediately upon completing Stage 4 (subject to any opposing unrevealed Plan lock rules).
    - **Intervene Plan:** Reveal the opponent's next face-down Plan card, trigger any `Pre-Plan` / plan-intervention effects, and move the card to the appropriate zone (Retirement or Hand per rule/effect).
- **End Phase:**
  - Resolve scheduled delayed triggers (`END_OF_YOUR_TURN` / `END_OF_ANY_TURN`) after checking board conditions.
  - Enforce hand size limits if applicable (e.g., discarding excess cards above 10 to `retirement`).
  - Clear end-of-turn temporary Inspiration boosts/debuffs and turn flags, then pass priority to the next turn.

---

## 5. Recommended Data Structures & Boundaries

Keep database schemas, engine types, and UI display helpers cleanly separated:

1. **Card Catalog Record (`Card` / `CardDefinition`)**
   - Store canonical database fields (`id`, `name`, `card_type`, `element`, `rarity`, `cost`, `power`, `traits`, `effect_text`, `image_url`, `set_code`).
   - Do **not** hardcode rarity or keyword assumptions into ID prefixes when effect text or `card_type` / `element` is authoritative.

2. **Board & Lane State (`AdventureSlot`, `StoryStageSlot`, `SceneCardInPlay`)**
   - Track per-lane state explicitly (`character`, `items`, `inspoBoost`, `isExhausted`, `treats`, `hadTreat`, `presents`, `hadPresent`, `preventRetireInContact`).
   - Track per-stage story state explicitly (`stage`, `storyCard`, `isStoryCompleted`, `planCard`, `isPlanRevealed`).
   - Maintain an explicit effect/trigger queue (`effectResolutionQueue`, `delayedTriggers`) so compound clauses, `Appear`/`Farewell` triggers, and end-of-turn triggers resolve deterministically without losing pending target or hand choices.

3. **Frontend Taxonomy & Presentation Layer**
   - Centralize rarity labels, Shining (`※`) ID/badge formatting, card type display names (`Main Character`), and foil CSS class mapping in a shared utility module so `DeckBuilder`, `CollectionBinder`, `ShopView`, and `StableHub` stay consistent.