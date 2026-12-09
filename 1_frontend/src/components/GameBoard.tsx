import React, { useState, useEffect, useRef, useCallback } from 'react';
import { API_BASE_URL, getWsBaseUrl } from '../config';
import { getCardFoilClass } from '../styles/cardFoil';
import { soundFX } from '../utils/soundEffects';
import CardPreviewModal from './CardPreviewModal';
import './GameBoard.css';

const CARD_BACK_URL = 'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/cards/CardBack.webp';
const MATCH_SESSION_KEY = 'mlp_active_match_session';

interface CardDefinition {
  id: string;
  cardNumber: string;
  name: string;
  type: string;
  element: string;
  cost: number;
  power: number;
  defense: number;
  traits?: string;
  effectText?: string;
  imageUrl?: string;
  rarity?: string;
  setCode?: string;
}

interface SceneCardInPlay {
  card: CardDefinition;
  isFaceUp: boolean;
  isExhausted: boolean;
}

interface StoryStageSlot {
  stage: 1 | 2 | 3 | 4;
  storyCard: CardDefinition | null;
  isStoryCompleted: boolean;
  planCard: CardDefinition | null;
  isPlanRevealed: boolean;
}

interface AdventureSlot {
  character: CardDefinition | null;
  items: CardDefinition[];
  inspoBoost: number;
  isExhausted?: boolean;
  treats?: number;
  hadTreat?: boolean;
  presents?: CardDefinition[];
  hadPresent?: boolean;
  preventRetireInContact?: boolean;
}

interface PendingTargetSelection {
  playerId?: '0' | '1';
  sourceCard: CardDefinition;
  sourceOrigin:
    | 'HAND_EVENT'
    | 'ADVENTURE_TAP'
    | 'MANE_ABILITY'
    | 'APPEAR_EFFECT'
    | 'FAREWELL_EFFECT'
    | 'PRE_PLAN_EFFECT'
    | 'STORY_PROMOTION'
    | 'DELAYED_TRIGGER';
  sourceLane?: 'left' | 'center' | 'right';
  effectAction: string;
  value: number;
  promptText: string;
  validTargets: {
    owner: 'SELF' | 'OPPONENT';
    lane: 'left' | 'center' | 'right';
  }[];
  selectedFromLane?: 'left' | 'center' | 'right';
}

interface PendingHandChoice {
  sourceCard: CardDefinition;
  playerId?: '0' | '1';
  choiceType:
    | 'DISCARD_FROM_HAND'
    | 'DISCARD_THEN_DRAW'
    | 'RECOVER_FROM_RETIREMENT'
    | 'REVIVE_FROM_RETIREMENT'
    | 'MOVE_HAND_TO_PLAN'
    | 'PICK_REVEALED_TO_HAND'
    | 'TOP_OR_BOTTOM_DECK'
    | 'CHOOSE_SCENE_TO_UNTAP'
    | 'CHOOSE_SCENE_TO_FLIP_UP'
    | 'CHOOSE_SCENE_TO_FLIP_DOWN'
    | 'CHOOSE_RIVAL_SCENE_TO_FLIP_DOWN'
    | 'END_PHASE_HAND_LIMIT';
  count: number;
  secondaryDrawCount?: number;
  promptText: string;
  candidateCards: CardDefinition[];
  validIndices?: number[];
  filterLabel?: string;
}

interface DelayedTriggerEntry {
  id: string;
  ownerId: '0' | '1';
  ownerName: string;
  sourceCard: CardDefinition;
  sourceLane?: 'left' | 'center' | 'right';
  timing: 'END_OF_YOUR_TURN' | 'END_OF_ANY_TURN';
  conditionText?: string;
  effectClause: string;
  createdTurn: number;
}

interface ManeSpeechBubble {
  id: string;
  text: string;
  tone: 'INFO' | 'EFFECT' | 'CHOICE' | 'WARNING';
  timestamp: number;
}

interface CardFlightAnimation {
  id: string;
  playerId: '0' | '1';
  kind: 'DRAW' | 'DISCARD' | 'RETIRE';
  count: number;
  cardName?: string;
  timestamp: number;
}

interface MatchRewardSummary {
  queueTier: 'QUICK_PLAY' | 'CASUAL' | 'RANKED' | 'PRIVATE';
  basePoints: number;
  firstWinBonus: number;
  streakBonus: number;
  totalEarned: number;
  newBalance: number;
  note: string;
}

interface ActionSpotlightEvent {
  id: string;
  actorId: '0' | '1';
  actorName: string;
  actionType: string;
  comicWord?: string;
  title: string;
  subtitle: string;
  card?: CardDefinition | null;
  lane?: 'left' | 'center' | 'right';
  timestamp: number;
}

interface ActionLogEntry {
  id: string;
  turn: number;
  actor: string;
  sourceCard?: string;
  text: string;
  category: 'PLAY' | 'EFFECT' | 'CLASH' | 'STORY' | 'SYSTEM';
  timestamp: number;
}

interface PlayerState {
  id: '0' | '1';
  displayName: string;
  maneCharacter?: CardDefinition | null;
  maneAbilityUsedThisTurn?: boolean;
  leader: CardDefinition | null;
  leaderAbilityUsedThisTurn?: boolean;
  mainDeck: CardDefinition[];
  sceneDeck: CardDefinition[];
  hand: CardDefinition[];
  retirement: CardDefinition[];
  sceneArea: SceneCardInPlay[];
  storyStages: StoryStageSlot[];
  storyProgress: number;
  adventureArea: {
    left: AdventureSlot;
    center: AdventureSlot;
    right: AdventureSlot;
  };
  mulliganStatus: 'PENDING' | 'KEPT' | 'MULLIGANED';
  turnsTaken: number;
  actedLanesThisTurn: ('left' | 'center' | 'right')[];
  nextCardCostDiscount?: { filter?: string; cardType?: string; amount: number } | null;
  isConnected?: boolean;
  speechBubble?: ManeSpeechBubble | null;
}

export interface LiveGameState {
  roomId: string;
  phase:
    | 'WAITING_FOR_PLAYERS'
    | 'VS_INTRO'
    | 'MULLIGAN'
    | 'MAIN_PHASE'
    | 'PENDING_TARGET'
    | 'PENDING_HAND_CHOICE'
    | 'CONTACT_INSPIRE'
    | 'CONTACT_RESOLUTION'
    | 'CLASH_HOLD'
    | 'BREAKTHROUGH_CHOICE'
    | 'REVEAL_HOLD'
    | 'END_PHASE'
    | 'GAME_OVER';
  firstPlayerId: '0' | '1';
  chooserId?: '0' | '1';
  firstPlayerChosen?: boolean;
  wheelSpinDegrees?: number;
  turnPlayerId: '0' | '1';
  turnNumber: number;
  winnerId: '0' | '1' | null;
  winReason?: string | null;
  turnDeadlineMs?: number;
  players: Record<'0' | '1', PlayerState>;
  contactState: {
    activeLane: 'left' | 'center' | 'right';
    laneQueue: ('left' | 'center' | 'right')[];
    promptPlayerId: '0' | '1';
    consecutivePasses: number;
    attackerBoostUsed: boolean;
    defenderBoostUsed: boolean;
    attackerEligibleBoostScenes: number;
    defenderEligibleBoostScenes: number;
    attackerPower: number;
    defenderPower: number;
  } | null;
  pendingTarget?: PendingTargetSelection | null;
  pendingHandChoice?: PendingHandChoice | null;
  delayedTriggers?: DelayedTriggerEntry[];
  lastClashEvent: {
    id: number;
    lane: 'left' | 'center' | 'right';
    attackerCard: CardDefinition;
    defenderCard: CardDefinition;
    attackerTotalPower: number;
    defenderTotalPower: number;
    outcome: 'ATTACKER_WINS' | 'DEFENDER_WINS' | 'TIE';
    acknowledgedBy: ('0' | '1')[];
  } | null;
  lastPlanRevealEvent: {
    id: number;
    stage: 1 | 2 | 3 | 4;
    defenderId: '0' | '1';
    defenderName: string;
    revealedCard: CardDefinition;
    hasPrePlanTrigger: boolean;
    triggeredEffectSummary: string | null;
    acknowledgedBy: ('0' | '1')[];
  } | null;
  lastStoryRevealEvent: {
    id: number;
    stage: 1 | 2 | 3 | 4;
    attackerId: '0' | '1';
    attackerName: string;
    storyCard: CardDefinition;
    triggeredEffectSummary: string | null;
    acknowledgedBy: ('0' | '1')[];
    isGameWinningStage: boolean;
  } | null;
  lastActionBanner?: ActionSpotlightEvent | null;
  lastCardFlight?: CardFlightAnimation | null;
  rewardSummary?: Partial<Record<'0' | '1', MatchRewardSummary>>;
  seriesState?: {
    format: 'BO1' | 'BO3';
    gameNumber: number;
    wins: Record<'0' | '1', number>;
    selectedDeckIndex: Record<'0' | '1', number>;
    nextGameReady: Record<'0' | '1', boolean>;
    lastGameLoserSeat?: '0' | '1';
    deckboxSummaries: Record<
      '0' | '1',
      { deckId: string; deckName: string; leader: CardDefinition | null }[]
    >;
  };
  announcements: { type: string; message: string; timestamp: number }[];
  actionLog?: ActionLogEntry[];
  debugTrace?: any[];
}

interface InspirationBreakdownDetails {
  cardName: string;
  laneName: string;
  baseInspiration: number;
  lines: { label: string; bonus: number; color: string }[];
  totalInspiration: number;
}

interface GameBoardProps {
  ws: WebSocket;
  gameState: LiveGameState;
  seat: '0' | '1' | 'spectator';
  isReconnecting?: boolean;
  onLeaveMatch: () => void;
}

const KNOWN_PET_NAMES = new Set([
  'angel',
  'winona',
  'philomena',
  'turtle',
  'tank',
  'owlowiscious',
  'opal',
  'opalescence',
  'gummy',
]);

const NON_CHARACTER_TYPES_CLIENT = new Set([
  'event',
  'scene',
  'item',
  'story',
  'plan',
  'mane',
  'mane character',
  'main character',
  'maincharacter',
]);

function isDeployableCharacterCard(card: CardDefinition | null | undefined): boolean {
  if (!card) return false;
  const norm = String(card.type || '').trim().toLowerCase();
  if (NON_CHARACTER_TYPES_CLIENT.has(norm)) return false;
  if (norm.includes('mane') || norm.includes('main')) return false;
  return true;
}

function isStoryCard(card: CardDefinition | null): boolean {
  if (!card) return false;
  return (
    card.type === 'Story' ||
    String(card.name || '').includes(' - ') ||
    String(card.name || '').includes(' – ')
  );
}

function cleanCardText(text?: string): string {
  if (!text) return '';
  return text
    .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, ' ')
    .replace(/<ref\b[^>]*\/?>/gi, ' ')
    .replace(/\{\{[^}]*$/g, '')
    .replace(/\{\{|\}\}/g, '')
    .replace(/\s*\[(?!Game Win\])[^\]]+\]\s*(?=$|\n)/gi, '')
    .replace(/\bonly\s+only\b/gi, 'Only')
    .trim();
}

function matchesClientKeyword(card: CardDefinition, filterText: string): boolean {
  const alts = filterText
    .split(/\s+or\s+/i)
    .map((p) => p.replace(/[｢\[「｣\]」]/g, '').trim().toLowerCase())
    .filter(Boolean);
  if (alts.length === 0) return true;
  const cardName = String(card.name || '').trim().toLowerCase();
  const cardElement = String(card.element || '').trim().toLowerCase();
  const isNonChar = NON_CHARACTER_TYPES_CLIENT.has(String(card.type || '').trim().toLowerCase());
  const combined = `${card.traits || ''} ${card.type || ''} ${cardElement}`.toLowerCase();
  for (const target of alts) {
    if (cardName === target) return true;
    if (isNonChar) continue;
    if (cardElement === target) return true;
    if (target === 'pet' && KNOWN_PET_NAMES.has(cardName)) return true;
    if (combined.includes(target)) return true;
  }
  return false;
}

function canItemAdornCharacter(itemCard: CardDefinition, targetChar: CardDefinition | null): boolean {
  if (!targetChar) return false;
  const text = cleanCardText(itemCard.effectText);
  const adornMatch = text.match(
    /only\s+adorn\s+([｢\[「][^｣\]」]+[｣\]」](?:\s+or\s+[｢\[「][^｣\]」]+[｣\]」])*)/i
  );
  if (!adornMatch) return true;
  return matchesClientKeyword(targetChar, adornMatch[1]);
}

function hasAdventureTapAbility(slot: AdventureSlot): boolean {
  const charText = cleanCardText(slot.character?.effectText);
  if (
    /Adventure\s*:\s*(?!While\b|At\s+the\s+end\s+of\b|When\s+(?:this\s+character|it)\s+intervenes\b)/i.test(
      charText
    )
  ) {
    return true;
  }
  for (const it of slot.items || []) {
    const itText = cleanCardText(it.effectText);
    if (/adorned\s+character\s+gains\s*:?\s*"[^"]*Adventure\s*:/i.test(itText)) return true;
  }
  return false;
}

function hasManeActivatedAbility(card: CardDefinition | null): boolean {
  if (!card) return false;
  return /Mane Character Ability|Main Character Ability|Mane Ability|Once per turn|Activate\s*:/i.test(
    cleanCardText(card.effectText)
  );
}

function getClientEffectiveCost(
  player: PlayerState,
  card: CardDefinition,
  rival?: PlayerState
): number {
  let cost = Math.max(0, Number(card.cost) || 0);
  if (cost === 0) return 0;
  const text = cleanCardText(card.effectText);
  const cardType = String(card.type || '').toLowerCase();

  const selfDisc = text.match(
    /-(\d+)\s*cost(?:\s+of\s+force\s+of\s+harmony)?\s+when\s+played\s+from\s+hand\s+(for\s+each\s+[^.]+)/i
  );
  if (selfDisc) {
    const perUnit = parseInt(selfDisc[1], 10) || 1;
    const clause = selfDisc[2];
    const allLanes: ('left' | 'center' | 'right')[] = ['left', 'center', 'right'];
    let mult = 0;
    if (/for\s+each\s+plan\s+in\s+your\s+story\s+area/i.test(clause)) {
      mult = player.storyStages.filter((s) => s.planCard !== null && !s.isPlanRevealed).length;
    } else if (/for\s+each\s+plan\s+in\s+rival'?s\s+story\s+area/i.test(clause) && rival) {
      mult = rival.storyStages.filter((s) => s.planCard !== null && !s.isPlanRevealed).length;
    } else if (/for\s+each\s+character\s+that\s+has\s+had\s+a\s+treat/i.test(clause)) {
      mult = allLanes.filter((l) => player.adventureArea[l].character && player.adventureArea[l].hadTreat).length;
    } else if (/for\s+each\s+present/i.test(clause)) {
      mult =
        allLanes.reduce((s, l) => s + (player.adventureArea[l].presents?.length || 0), 0) +
        (rival ? allLanes.reduce((s, l) => s + (rival.adventureArea[l].presents?.length || 0), 0) : 0);
    } else {
      const bm = clause.match(/for\s+each\s+([｢\[「][^｣\]」]+[｣\]」](?:\s+or\s+[｢\[「][^｣\]」]+[｣\]」])*)/i);
      if (bm) {
        mult = allLanes.filter((l) => {
          const c = player.adventureArea[l].character;
          return c !== null && matchesClientKeyword(c, bm[1]);
        }).length;
      }
    }
    cost = Math.max(0, cost - perUnit * mult);
  }

  if (player.nextCardCostDiscount) {
    const d = player.nextCardCostDiscount;
    const typeOk = !d.cardType || cardType.includes(d.cardType.toLowerCase());
    const nameOk = !d.filter || matchesClientKeyword(card, d.filter);
    if (typeOk && nameOk) cost = Math.max(0, cost - d.amount);
  }

  return cost;
}

function canAffordCardWithHarmony(
  player: PlayerState,
  card: CardDefinition,
  rival?: PlayerState
): boolean {
  const text = cleanCardText(card.effectText);
  const sceneReq = text.match(
    /only\s+(?:(?:use|play|activate)\s+)?when\s+(?:there\s+are|you\s+have)\s+(?:at\s+least\s+)?(\d+)(?:\s+or\s+more|\+)?\s+scenes?\s+in\s+(?:your\s+)?scene\s+area/i
  );
  if (sceneReq && player.sceneArea.length < (parseInt(sceneReq[1], 10) || 1)) {
    return false;
  }

  const cost = getClientEffectiveCost(player, card, rival);
  if (cost === 0) return true;
  const untappedScenes = player.sceneArea.filter((s) => !s.isExhausted);
  if (untappedScenes.length < cost) return false;
  const el = String(card.element || 'Everyday').trim().toLowerCase();
  if (!el || el === 'everyday' || el === 'none') return true;
  return untappedScenes.some((s) => {
    if (!s.isFaceUp) return true;
    const sEl = String(s.card.element || 'Everyday').trim().toLowerCase();
    return sEl === el || sEl === 'everyday' || sEl === 'none';
  });
}

function computeClientInspirationDetails(
  gameState: LiveGameState,
  player: PlayerState,
  laneKey: 'left' | 'center' | 'right'
): InspirationBreakdownDetails {
  const rivalId: '0' | '1' = player.id === '0' ? '1' : '0';
  const rival = gameState.players[rivalId];
  const slot = player.adventureArea[laneKey];
  const char = slot.character!;
  const baseInspiration = Number(char.power) || 0;
  const lines: { label: string; bonus: number; color: string }[] = [];
  const isOwnersTurn = gameState.turnPlayerId === player.id;
  const allLanes: ('left' | 'center' | 'right')[] = ['left', 'center', 'right'];

  const getScale = (text: string): number => {
    if (/for\s+each\s+character\s+in\s+your\s+and\s+your\s+rival'?s\s+adventure\s+area/i.test(text)) {
      return (
        allLanes.filter((l) => player.adventureArea[l].character !== null).length +
        allLanes.filter((l) => rival.adventureArea[l].character !== null).length
      );
    }
    if (/for\s+each\s+character\s+in\s+your\s+adventure\s+area/i.test(text)) {
      return allLanes.filter((l) => player.adventureArea[l].character !== null).length;
    }
    if (/for\s+each\s+empty\s+slot/i.test(text)) {
      return allLanes.filter((l) => player.adventureArea[l].character === null).length;
    }
    if (/for\s+each\s+event\s+in\s+your\s+retirement/i.test(text)) {
      return player.retirement.filter((c) => String(c.type || '').toLowerCase() === 'event').length;
    }
    const bm = text.match(/for\s+each\s+([｢\[「][^｣\]」]+[｣\]」](?:\s+or\s+[｢\[「][^｣\]」]+[｣\]」])*)\s+in\s+your\s+adventure/i);
    if (bm) {
      return allLanes.filter((l) => {
        const c = player.adventureArea[l].character;
        return c !== null && matchesClientKeyword(c, bm[1]);
      }).length;
    }
    return 1;
  };

  const checkPassive = (rawText?: string, isSelf = false, isAttached = false): number => {
    const text = cleanCardText(rawText);
    if (
      !text ||
      /Inspo Boost|Inspiration Boost|Pre-Plan|Appear\s*:|Farewell\s*:|When promoted|until the end of|at the end of/i.test(
        text
      )
    ) {
      return 0;
    }
    const isContAdv = /^adventure\s*:\s*(?:while|this\s+character|each\s+character)/i.test(text);
    if (/^adventure\s*:/i.test(text) && !isContAdv) return 0;

    const m = text.match(/get[s]?\s*\+(\d+)\s*(?:Inspiration|Power)/i);
    if (!m) return 0;
    if (/(?:during|in)\s+your\s+turn/i.test(text) && !isOwnersTurn) return 0;
    if (/(?:during|in)\s+rival'?s\s+turn/i.test(text) && isOwnersTurn) return 0;
    if (/this\s+character\s+gets/i.test(text) && !isSelf && !isAttached) return 0;
    if (/adorned\s+character\s+gets/i.test(text) && !isAttached) return 0;
    if (/left\s+lane/i.test(text) && laneKey !== 'left') return 0;
    if (/center\s+lane/i.test(text) && laneKey !== 'center') return 0;
    if (/right\s+lane/i.test(text) && laneKey !== 'right') return 0;

    const whileB = text.match(/while\s+there\s+(?:is|are)\s+(?:any|a|an)\s+([｢\[「][^｣\]」]+[｣\]」](?:\s+or\s+[｢\[「][^｣\]」]+[｣\]」])*)\s+in\s+your\s+adventure/i);
    if (whileB) {
      const ok = allLanes.some((l) => {
        const c = player.adventureArea[l].character;
        return c !== null && matchesClientKeyword(c, whileB[1]);
      });
      if (!ok) return 0;
    }
    if (/while\s+there\s+(?:is|are)\s+(?:any\s+)?untapped\s+scenes?/i.test(text)) {
      if (!player.sceneArea.some((sc) => !sc.isExhausted)) return 0;
    }
    if (
      /while\s+there\s+(?:is|are)\s+(?:any|a|an)\s+character\s+adorned\s+with\s+(?:an\s+)?item\s+in\s+your\s+adventure\s+area/i.test(
        text
      )
    ) {
      const hasAdorned = allLanes.some(
        (l) => player.adventureArea[l].character !== null && player.adventureArea[l].items.length > 0
      );
      if (!hasAdorned) return 0;
    }
    if (/while\s+adorned\s+with\s+(?:an\s+)?item/i.test(text) && slot.items.length === 0) return 0;
    if (/while\s+there\s+is\s+(?:any|an)\s+item\s+in\s+your\s+retirement/i.test(text)) {
      if (!player.retirement.some((c) => String(c.type || '').toLowerCase() === 'item')) return 0;
    }
    if (/while\s+there\s+is\s+(?:any|an)\s+event\s+in\s+your\s+retirement/i.test(text)) {
      if (!player.retirement.some((c) => String(c.type || '').toLowerCase() === 'event')) return 0;
    }
    return (parseInt(m[1], 10) || 0) * getScale(text);
  };

  const selfB = checkPassive(char.effectText, true, false);
  if (selfB > 0) {
    lines.push({ label: `Passive (${char.name})`, bonus: selfB, color: '#fde047' });
  }

  for (const it of slot.items) {
    const itBonus = (Number(it.power) || 0) + checkPassive(it.effectText, false, true);
    if (itBonus !== 0) {
      lines.push({ label: `Item (${it.name})`, bonus: itBonus, color: '#38bdf8' });
    }
  }

  for (const otherLane of allLanes) {
    if (otherLane === laneKey) continue;
    const oSlot = player.adventureArea[otherLane];
    if (!oSlot.character) continue;
    const isAdj =
      (laneKey === 'left' && otherLane === 'center') ||
      (laneKey === 'center' && (otherLane === 'left' || otherLane === 'right')) ||
      (laneKey === 'right' && otherLane === 'center');
    for (const oIt of oSlot.items) {
      const t = cleanCardText(oIt.effectText);
      if (
        /other\s+characters?\s+in\s+your\s+adventure\s+area\s+get/i.test(t) ||
        (isAdj && /characters?\s+next\s+to\s+adorned\s+character\s+get/i.test(t))
      ) {
        const m = t.match(/get[s]?\s*\+(\d+)\s*(?:Inspiration|Power)/i);
        if (m) lines.push({ label: `Item Aura (${oIt.name})`, bonus: parseInt(m[1], 10) || 1, color: '#38bdf8' });
      }
    }
  }

  const maneCard = player.maneCharacter || player.leader;
  if (maneCard) {
    const lb = checkPassive(maneCard.effectText);
    if (lb > 0) lines.push({ label: `Mane Character (${maneCard.name})`, bonus: lb, color: '#fde047' });
  }

  for (const sc of player.sceneArea) {
    if (!sc.isFaceUp) continue;
    const sb = checkPassive(sc.card.effectText);
    if (sb > 0) lines.push({ label: `Scene (${sc.card.name})`, bonus: sb, color: '#34d399' });
  }

  for (const st of player.storyStages) {
    if (!st.isStoryCompleted || !st.storyCard) continue;
    const stb = checkPassive(st.storyCard.effectText);
    if (stb > 0) lines.push({ label: `Story Stage ${st.stage}`, bonus: stb, color: '#c084fc' });
  }

  if ((slot.inspoBoost || 0) !== 0) {
    lines.push({
      label: slot.inspoBoost > 0 ? 'Inspiration Boost / Event Modifiers' : 'Rival Debuffs',
      bonus: slot.inspoBoost,
      color: '#f472b6',
    });
  }

  const totalInspiration = Math.max(0, baseInspiration + lines.reduce((sum, l) => sum + l.bonus, 0));
  return {
    cardName: char.name,
    laneName: laneKey.toUpperCase(),
    baseInspiration,
    lines,
    totalInspiration,
  };
}

function checkSceneInspireEligibility(
  scene: SceneCardInPlay,
  targetChar: CardDefinition | null
): { eligible: boolean; reason?: string } {
  if (scene.isFaceUp === false) return { eligible: false, reason: 'Face-down Scene cannot boost' };
  if (!targetChar) return { eligible: false, reason: 'No character in active lane' };

  const text = cleanCardText(scene.card.effectText);
  const hasInspo = /Inspo Boost|Inspiration Boost|\+\d+\s*Inspiration/i.test(text);

  if (!hasInspo) return { eligible: false, reason: 'No Inspiration Boost text on card' };

  const charBracketMatch = text.match(/[｢\[「]([^｣\]」]+)[｣\]」]/);
  if (charBracketMatch && !matchesClientKeyword(targetChar, charBracketMatch[1])) {
    return { eligible: false, reason: `Only boosts ${charBracketMatch[1].trim()}` };
  }

  const elements = ['magic', 'loyalty', 'honesty', 'generosity', 'kindness', 'laughter'];
  for (const el of elements) {
    const elRegex = new RegExp(`your\\s+${el}\\s+character`, 'i');
    if (elRegex.test(text) && String(targetChar.element || '').toLowerCase() !== el) {
      return { eligible: false, reason: `Only boosts ${el.toUpperCase()} characters` };
    }
  }

  return { eligible: true };
}

function detectMobilePhoneViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const isTouchLike =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPod|Mobile/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1);
  return (
    window.innerWidth <= 768 ||
    (isTouchLike && window.innerWidth <= 900 && window.innerHeight > window.innerWidth)
  );
}

const CONFETTI_COLORS = ['#fde047', '#f472b6', '#38bdf8', '#a855f7', '#34d399', '#fb7185'];

export default function GameBoard({
  ws,
  gameState,
  seat,
  isReconnecting,
  onLeaveMatch,
}: GameBoardProps) {
  const [selectedHandCardId, setSelectedHandCardId] = useState<string | null>(null);
  const [draggedHandCardId, setDraggedHandCardId] = useState<string | null>(null);
  const [dragOverField, setDragOverField] = useState<boolean>(false);
  const [localHintText, setLocalHintText] = useState<string | null>(null);
  const [inspectedCard, setInspectedCard] = useState<CardDefinition | null>(null);
  const [hoveredActingCard, setHoveredActingCard] = useState<CardDefinition | null>(null);
  const [viewedRetirement, setViewedRetirement] = useState<{
    ownerName: string;
    cards: CardDefinition[];
  } | null>(null);
  const [powerBreakdown, setPowerBreakdown] = useState<InspirationBreakdownDetails | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(180);

  const [isMuted, setIsMuted] = useState<boolean>(() => soundFX.isMuted());

  const [isOneHandMobile, setIsOneHandMobile] = useState<boolean>(() =>
    detectMobilePhoneViewport()
  );
  const [openMobileDrawer, setOpenMobileDrawer] = useState<'NONE' | 'TOP_OPP' | 'BOTTOM_SELF'>('NONE');
  const [openRetireSide, setOpenRetireSide] = useState<'NONE' | 'LEFT_OPP' | 'RIGHT_SELF'>('NONE');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const trayDragStartYRef = useRef<number | null>(null);
  const trayDragTargetRef = useRef<'TOP_OPP' | 'BOTTOM_SELF' | null>(null);

  const [wheelAngle, setWheelAngle] = useState<number>(0);
  const [wheelSettled, setWheelSettled] = useState<boolean>(false);
  const vsSpinStartedRef = useRef<boolean>(false);

  const [isMobileLogOpen, setIsMobileLogOpen] = useState<boolean>(false);
  const [logTab, setLogTab] = useState<'LOG' | 'DEBUG'>('LOG');
  const [spotlightBanner, setSpotlightBanner] = useState<ActionSpotlightEvent | null>(null);
  const [cardFlightToast, setCardFlightToast] = useState<CardFlightAnimation | null>(null);
  const lastSeenSpotlightIdRef = useRef<string | null>(null);
  const lastSeenFlightIdRef = useRef<string | null>(null);
  const lastSeenClashIdRef = useRef<number | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const [pickedChoiceIndices, setPickedChoiceIndices] = useState<number[]>([]);

  const [showInMatchBugModal, setShowInMatchBugModal] = useState(false);
  const [inMatchBugSummary, setInMatchBugSummary] = useState('');
  const [submittingMatchBug, setSubmittingMatchBug] = useState(false);

  const [turnBannerText, setTurnBannerText] = useState<string | null>(null);
  const prevTurnKeyRef = useRef<string | null>(null);

  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeWsRef = useRef<WebSocket>(ws);
  const queuedActionsRef = useRef<{ action: string; payload: any }[]>([]);
  const reconnectingSocketRef = useRef<WebSocket | null>(null);

  const mySeat: '0' | '1' = seat === '1' ? '1' : '0';
  const oppSeat: '0' | '1' = mySeat === '0' ? '1' : '0';
  const isSpectator = seat === 'spectator';

  const toggleMobileTray = useCallback((tray: 'TOP_OPP' | 'BOTTOM_SELF') => {
    setMobileMenuOpen(false);
    setOpenRetireSide('NONE');
    setOpenMobileDrawer((prev) => (prev === tray ? 'NONE' : tray));
  }, []);

  const toggleRetireSide = useCallback((side: 'LEFT_OPP' | 'RIGHT_SELF') => {
    setMobileMenuOpen(false);
    setOpenMobileDrawer('NONE');
    setOpenRetireSide((prev) => (prev === side ? 'NONE' : side));
  }, []);

  const closeAllMobileOverlays = useCallback(() => {
    setOpenMobileDrawer('NONE');
    setOpenRetireSide('NONE');
    setMobileMenuOpen(false);
  }, []);

  const flushQueuedActions = useCallback(
    (socket: WebSocket) => {
      if (socket.readyState !== WebSocket.OPEN || isSpectator) return;
      while (queuedActionsRef.current.length > 0) {
        const next = queuedActionsRef.current.shift();
        if (next) {
          socket.send(JSON.stringify({ type: 'GAME_ACTION', action: next.action, payload: next.payload }));
        }
      }
    },
    [isSpectator]
  );

  useEffect(() => {
    activeWsRef.current = ws;
    if (ws.readyState === WebSocket.OPEN) {
      flushQueuedActions(ws);
    } else if (ws.readyState === WebSocket.CONNECTING) {
      const onOpen = () => flushQueuedActions(ws);
      ws.addEventListener('open', onOpen, { once: true });
      return () => ws.removeEventListener('open', onOpen);
    }
  }, [ws, flushQueuedActions]);

  const ensureMatchSocketReady = useCallback(() => {
    const current = activeWsRef.current;
    if (current && current.readyState === WebSocket.OPEN) {
      flushQueuedActions(current);
      return;
    }
    if (current && current.readyState === WebSocket.CONNECTING) {
      current.addEventListener('open', () => flushQueuedActions(current), { once: true });
      return;
    }
    if (
      reconnectingSocketRef.current &&
      (reconnectingSocketRef.current.readyState === WebSocket.OPEN ||
        reconnectingSocketRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const savedRaw = localStorage.getItem(MATCH_SESSION_KEY);
    if (!savedRaw) return;
    try {
      const saved = JSON.parse(savedRaw);
      if (!saved?.roomCode || !saved?.sessionToken) return;
      const recoveryWs = new WebSocket(getWsBaseUrl());
      reconnectingSocketRef.current = recoveryWs;
      recoveryWs.onopen = () => {
        activeWsRef.current = recoveryWs;
        recoveryWs.send(
          JSON.stringify({
            type: 'RECONNECT_MATCH',
            roomCode: saved.roomCode,
            seat: saved.seat || mySeat,
            sessionToken: saved.sessionToken,
          })
        );
        setTimeout(() => flushQueuedActions(recoveryWs), 120);
      };
      recoveryWs.onclose = () => {
        if (reconnectingSocketRef.current === recoveryWs) {
          reconnectingSocketRef.current = null;
        }
      };
    } catch {
      // Ignore malformed session storage
    }
  }, [flushQueuedActions, mySeat]);

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        ensureMatchSocketReady();
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [ensureMatchSocketReady]);

  const sendAction = useCallback(
    (action: string, payload: any = {}) => {
      if (isSpectator) return;
      const targetWs =
        activeWsRef.current?.readyState === WebSocket.OPEN
          ? activeWsRef.current
          : ws.readyState === WebSocket.OPEN
          ? ws
          : null;

      if (targetWs && targetWs.readyState === WebSocket.OPEN) {
        targetWs.send(JSON.stringify({ type: 'GAME_ACTION', action, payload }));
        return;
      }

      queuedActionsRef.current.push({ action, payload });
      ensureMatchSocketReady();
    },
    [isSpectator, ws, ensureMatchSocketReady]
  );

  const me = gameState.players[mySeat];
  const opp = gameState.players[oppSeat];
  const myMane = me.maneCharacter || me.leader || null;
  const oppMane = opp.maneCharacter || opp.leader || null;
  const isMyTurn = !isSpectator && gameState.turnPlayerId === mySeat;

  const myOpenScenes = me.sceneArea.filter((s) => !Boolean(s.isExhausted)).length;
  const myTotalScenes = me.sceneArea.length;
  const oppOpenScenes = opp.sceneArea.filter((s) => !Boolean(s.isExhausted)).length;
  const oppTotalScenes = opp.sceneArea.length;
  const activeTurnOwnerName = gameState.players[gameState.turnPlayerId]?.displayName || 'Duelist';

  useEffect(() => {
    const handleResize = () => {
      setIsOneHandMobile(detectMobilePhoneViewport());
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!localHintText) return;
    const timer = setTimeout(() => setLocalHintText(null), 3500);
    return () => clearTimeout(timer);
  }, [localHintText]);

  useEffect(() => {
    const banner = gameState.lastActionBanner;
    if (!banner) return;
    if (lastSeenSpotlightIdRef.current !== banner.id) {
      lastSeenSpotlightIdRef.current = banner.id;
      setSpotlightBanner(banner);
      if (banner.actionType === 'TRIGGER_KEYWORD' || banner.actionType === 'DELAYED_TRIGGER') {
        soundFX.playKeywordChime();
      } else {
        soundFX.playCardSnap();
      }
      const timer = setTimeout(() => setSpotlightBanner(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [gameState.lastActionBanner?.id]);

  useEffect(() => {
    const flight = gameState.lastCardFlight;
    if (!flight) return;
    if (lastSeenFlightIdRef.current !== flight.id) {
      lastSeenFlightIdRef.current = flight.id;
      setCardFlightToast(flight);
      if (flight.kind === 'DRAW') {
        soundFX.playCardDraw(flight.count);
      } else {
        soundFX.playCardSnap();
      }
      const timer = setTimeout(() => setCardFlightToast(null), 1450);
      return () => clearTimeout(timer);
    }
  }, [gameState.lastCardFlight?.id]);

  useEffect(() => {
    if (gameState.phase === 'CLASH_HOLD' && gameState.lastClashEvent) {
      if (lastSeenClashIdRef.current !== gameState.lastClashEvent.id) {
        lastSeenClashIdRef.current = gameState.lastClashEvent.id;
        soundFX.playClashImpact();
      }
    }
  }, [gameState.phase, gameState.lastClashEvent?.id]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [gameState.actionLog?.length, gameState.debugTrace?.length, logTab, isMobileLogOpen]);

  useEffect(() => {
    setPickedChoiceIndices([]);
  }, [gameState.phase, gameState.pendingHandChoice?.promptText]);

  useEffect(() => {
    const updateRemaining = () => {
      if (gameState.turnDeadlineMs) {
        const diff = Math.max(0, Math.ceil((gameState.turnDeadlineMs - Date.now()) / 1000));
        setSecondsLeft(diff);
      }
    };
    updateRemaining();
    const interval = setInterval(updateRemaining, 1000);
    return () => clearInterval(interval);
  }, [gameState.turnDeadlineMs]);

  const nextStoryIndex = me.storyProgress;
  const opponentPairedPlanSlot = opp.storyStages[nextStoryIndex];
  const canProgressStory =
    nextStoryIndex < 4 &&
    Boolean(opponentPairedPlanSlot?.isPlanRevealed || !opponentPairedPlanSlot?.planCard);

  const nextOpponentPlanStage = opp.storyStages.find(
    (s) => s.planCard !== null && !s.isPlanRevealed
  );

  useEffect(() => {
    if (gameState.phase === 'REVEAL_HOLD' || gameState.phase === 'CLASH_HOLD') return;

    if (
      gameState.phase === 'MAIN_PHASE' ||
      gameState.phase === 'CONTACT_INSPIRE' ||
      gameState.phase === 'BREAKTHROUGH_CHOICE'
    ) {
      const turnKey = `${gameState.turnNumber}-${gameState.turnPlayerId}`;
      if (prevTurnKeyRef.current !== turnKey) {
        prevTurnKeyRef.current = turnKey;
        const label = isSpectator
          ? `${gameState.players[gameState.turnPlayerId].displayName}'s Turn`
          : gameState.turnPlayerId === mySeat
          ? '✨ Your Turn! ✨'
          : "👑 Opponent's Turn";
        setTurnBannerText(label);
        const timer = setTimeout(() => setTurnBannerText(null), 1750);
        return () => clearTimeout(timer);
      }
    }
  }, [gameState.turnPlayerId, gameState.turnNumber, gameState.phase, mySeat, isSpectator]);

  useEffect(() => {
    if (gameState.phase !== 'VS_INTRO') {
      vsSpinStartedRef.current = false;
      setWheelSettled(false);
      setWheelAngle(0);
      return;
    }

    if (!vsSpinStartedRef.current) {
      vsSpinStartedRef.current = true;
      setWheelSettled(false);
      setWheelAngle(0);
      soundFX.playWheelSpin();

      const targetAngle =
        gameState.wheelSpinDegrees || (gameState.firstPlayerId === '0' ? 2070 : 1890);
      const kickTimer = setTimeout(() => setWheelAngle(targetAngle), 80);
      const settleTimer = setTimeout(() => setWheelSettled(true), 3200);

      return () => {
        clearTimeout(kickTimer);
        clearTimeout(settleTimer);
      };
    }
  }, [gameState.phase, gameState.wheelSpinDegrees, gameState.firstPlayerId]);

  useEffect(() => {
    if (gameState.phase === 'VS_INTRO' && !isSpectator && gameState.firstPlayerChosen) {
      const ackTimer = setTimeout(() => sendAction('ACK_VS_INTRO'), 600);
      return () => clearTimeout(ackTimer);
    }
  }, [gameState.phase, gameState.firstPlayerChosen, isSpectator, sendAction]);

  useEffect(() => {
    if (gameState.phase === 'CLASH_HOLD' && gameState.lastClashEvent && !isSpectator) {
      if (!gameState.lastClashEvent.acknowledgedBy.includes(mySeat)) {
        const timer = setTimeout(() => sendAction('ACK_CLASH_ANIMATION'), 3800);
        return () => clearTimeout(timer);
      }
    }
  }, [gameState.phase, gameState.lastClashEvent?.id, isSpectator, mySeat, sendAction]);

  const handleSubmitMatchBug = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inMatchBugSummary.trim()) return;
    setSubmittingMatchBug(true);

    const compactSnapshot = {
      roomId: gameState.roomId,
      phase: gameState.phase,
      turnNumber: gameState.turnNumber,
      turnPlayerId: gameState.turnPlayerId,
      firstPlayerId: gameState.firstPlayerId,
      contactState: gameState.contactState,
      pendingTarget: gameState.pendingTarget,
      pendingHandChoice: gameState.pendingHandChoice,
      delayedTriggers: gameState.delayedTriggers,
      players: {
        '0': {
          displayName: gameState.players['0'].displayName,
          maneCharacter: gameState.players['0'].maneCharacter || gameState.players['0'].leader,
          leader: gameState.players['0'].leader,
          storyProgress: gameState.players['0'].storyProgress,
          storyStages: gameState.players['0'].storyStages,
          sceneArea: gameState.players['0'].sceneArea,
          adventureArea: gameState.players['0'].adventureArea,
          handCount: gameState.players['0'].hand.length,
          hand: gameState.players['0'].hand,
          retirement: gameState.players['0'].retirement,
        },
        '1': {
          displayName: gameState.players['1'].displayName,
          maneCharacter: gameState.players['1'].maneCharacter || gameState.players['1'].leader,
          leader: gameState.players['1'].leader,
          storyProgress: gameState.players['1'].storyProgress,
          storyStages: gameState.players['1'].storyStages,
          sceneArea: gameState.players['1'].sceneArea,
          adventureArea: gameState.players['1'].adventureArea,
          handCount: gameState.players['1'].hand.length,
          hand: gameState.players['1'].hand,
          retirement: gameState.players['1'].retirement,
        },
      },
      actionLog: gameState.actionLog || [],
      debugTrace: gameState.debugTrace || [],
    };

    const clientMeta = {
      url: window.location.href,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      userAgent: navigator.userAgent,
      seat,
      isOneHandMobile,
      selectedHandCardId,
      submittedAtLocal: new Date().toString(),
    };

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE_URL}/api/bug-reports`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          category: 'IN_MATCH_GAMEPLAY',
          roomCode: gameState.roomId,
          seat,
          reporterName: me?.displayName || 'Duelist',
          summary: inMatchBugSummary.trim(),
          boardSnapshot: compactSnapshot,
          clientMeta,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        alert(`🐞 Match Bug Report #${data.reportId} saved with full board state & diagnostic clues!`);
        setInMatchBugSummary('');
        setShowInMatchBugModal(false);
        return;
      }
      throw new Error(data.error || `HTTP ${res.status}`);
    } catch {
      const liveWs = activeWsRef.current?.readyState === WebSocket.OPEN ? activeWsRef.current : ws;
      if (liveWs.readyState === WebSocket.OPEN) {
        liveWs.send(
          JSON.stringify({
            type: 'REPORT_BUG',
            roomCode: gameState.roomId,
            seat,
            reporterName: me?.displayName || 'Duelist',
            summary: inMatchBugSummary.trim(),
            boardSnapshot: compactSnapshot,
            clientMeta,
          })
        );
        alert('🐞 Match Bug Report submitted via live match connection!');
        setInMatchBugSummary('');
        setShowInMatchBugModal(false);
      } else {
        alert('Unable to reach server to submit bug report. Please check your connection.');
      }
    } finally {
      setSubmittingMatchBug(false);
    }
  };

  const selectedHandCard = me.hand.find((c) => c.id === selectedHandCardId) || null;
  const activeDraggedCard =
    (draggedHandCardId ? me.hand.find((c) => c.id === draggedHandCardId) : null) ||
    selectedHandCard;

  const isMyPendingTargetTurn =
    !isSpectator &&
    gameState.phase === 'PENDING_TARGET' &&
    Boolean(gameState.pendingTarget) &&
    (gameState.pendingTarget?.playerId
      ? gameState.pendingTarget.playerId === mySeat
      : isMyTurn);

  const handleHandCardClick = (card: CardDefinition) => {
    setHoveredActingCard(card);
    if (isOneHandMobile) {
      closeAllMobileOverlays();
    }
    if (selectedHandCardId === card.id) {
      setSelectedHandCardId(null);
      setLocalHintText(null);
      return;
    }

    if (!isMyTurn) {
      setLocalHintText(`Wait for ${opp.displayName}'s turn!`);
      return;
    }

    if (gameState.phase !== 'MAIN_PHASE') {
      setLocalHintText(`Finish resolving ${gameState.phase} first!`);
      return;
    }

    const effCost = getClientEffectiveCost(me, card, opp);
    if (!canAffordCardWithHarmony(me, card, opp)) {
      setLocalHintText(
        `Need ${effCost} Force of Harmony (${card.element}) for ${card.name}!`
      );
      return;
    }

    setSelectedHandCardId(card.id);
    setLocalHintText(null);
  };

  const playSpecificCardToLaneOrField = (
    card: CardDefinition,
    lane?: 'left' | 'center' | 'right'
  ) => {
    if (!isMyTurn || gameState.phase !== 'MAIN_PHASE') return false;
    const effCost = getClientEffectiveCost(me, card, opp);
    if (!canAffordCardWithHarmony(me, card, opp)) {
      setLocalHintText(`Need ${effCost} Force of Harmony (${card.element}) for ${card.name}!`);
      return false;
    }

    const normType = String(card.type || '').trim().toLowerCase();

    if (normType === 'event') {
      sendAction('PLAY_CARD', { cardId: card.id });
      setSelectedHandCardId(null);
      return true;
    }

    const chosenLane: 'left' | 'center' | 'right' =
      lane ||
      (['left', 'center', 'right'] as const).find(
        (l) => me.adventureArea[l].character === null
      ) ||
      'left';

    const slot = me.adventureArea[chosenLane];

    if (isDeployableCharacterCard(card)) {
      if (slot.character !== null) {
        setLocalHintText(`${chosenLane.toUpperCase()} lane is occupied!`);
        return false;
      }
      sendAction('PLAY_CARD', { cardId: card.id, laneIndex: chosenLane, lane: chosenLane });
      setSelectedHandCardId(null);
      return true;
    }

    if (normType === 'item') {
      if (!canItemAdornCharacter(card, slot.character)) {
        setLocalHintText(`Cannot adorn ${slot.character?.name || 'empty lane'}!`);
        return false;
      }
      sendAction('PLAY_CARD', { cardId: card.id, laneIndex: chosenLane, lane: chosenLane });
      setSelectedHandCardId(null);
      return true;
    }

    return false;
  };

  const deploySelectedCardToLane = (lane: 'left' | 'center' | 'right') => {
    if (!selectedHandCard) return;
    playSpecificCardToLaneOrField(selectedHandCard, lane);
  };

  const handleAdventureSlotClick = (
    ownerSide: 'SELF' | 'OPPONENT',
    lane: 'left' | 'center' | 'right'
  ) => {
    if (isOneHandMobile && (openMobileDrawer !== 'NONE' || openRetireSide !== 'NONE' || mobileMenuOpen)) {
      closeAllMobileOverlays();
    }

    if (isMyPendingTargetTurn && gameState.pendingTarget) {
      const isValid = gameState.pendingTarget.validTargets.some(
        (t) => t.owner === ownerSide && t.lane === lane
      );
      if (isValid) {
        sendAction('SELECT_TARGET', { targetOwner: ownerSide, laneIndex: lane });
      }
      return;
    }

    if (!isMyTurn) {
      setLocalHintText(`It's ${opp.displayName}'s turn!`);
      return;
    }

    if (ownerSide === 'SELF' && gameState.phase === 'MAIN_PHASE' && selectedHandCard) {
      deploySelectedCardToLane(lane);
    }
  };

  const handleFieldDrop = (e: React.DragEvent, lane?: 'left' | 'center' | 'right') => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverField(false);
    const cardIdFromTransfer = e.dataTransfer?.getData('text/plain') || draggedHandCardId;
    setDraggedHandCardId(null);
    if (!cardIdFromTransfer || !isMyTurn || gameState.phase !== 'MAIN_PHASE') return;
    const card = me.hand.find((c) => c.id === cardIdFromTransfer);
    if (!card) return;
    playSpecificCardToLaneOrField(card, lane);
  };

  const handleContextMenu = (e: React.MouseEvent, card: CardDefinition | null) => {
    e.preventDefault();
    if (card) setInspectedCard(card);
  };

  const handleTouchStartInspect = (card: CardDefinition | null) => {
    if (!card) return;
    longPressTimer.current = setTimeout(() => {
      setInspectedCard(card);
    }, 450);
  };

  const handleTouchEndInspect = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const openRetirementModal = (player: PlayerState) => {
    setViewedRetirement({
      ownerName: player.displayName,
      cards: [...player.retirement].reverse(),
    });
  };

  const updateTraySwipeDelta = (clientY: number) => {
    if (trayDragStartYRef.current === null || !trayDragTargetRef.current) return;
    const deltaY = clientY - trayDragStartYRef.current;
    const target = trayDragTargetRef.current;

    if (target === 'TOP_OPP') {
      if (openMobileDrawer !== 'TOP_OPP' && deltaY > 22) {
        setMobileMenuOpen(false);
        setOpenRetireSide('NONE');
        setOpenMobileDrawer('TOP_OPP');
        trayDragStartYRef.current = clientY;
      } else if (openMobileDrawer === 'TOP_OPP' && deltaY < -22) {
        setOpenMobileDrawer('NONE');
        trayDragStartYRef.current = null;
        trayDragTargetRef.current = null;
      }
    } else if (target === 'BOTTOM_SELF') {
      if (openMobileDrawer !== 'BOTTOM_SELF' && deltaY < -22) {
        setMobileMenuOpen(false);
        setOpenRetireSide('NONE');
        setOpenMobileDrawer('BOTTOM_SELF');
        trayDragStartYRef.current = clientY;
      } else if (openMobileDrawer === 'BOTTOM_SELF' && deltaY > 22) {
        setOpenMobileDrawer('NONE');
        trayDragStartYRef.current = null;
        trayDragTargetRef.current = null;
      }
    }
  };

  const handleTrayPointerDown = (
    e: React.PointerEvent,
    tray: 'TOP_OPP' | 'BOTTOM_SELF'
  ) => {
    trayDragStartYRef.current = e.clientY;
    trayDragTargetRef.current = tray;
  };

  const handleTrayPointerMove = (e: React.PointerEvent) => {
    updateTraySwipeDelta(e.clientY);
  };

  const handleTrayPointerUp = () => {
    trayDragStartYRef.current = null;
    trayDragTargetRef.current = null;
  };

  const handleTrayTouchStart = (
    e: React.TouchEvent,
    tray: 'TOP_OPP' | 'BOTTOM_SELF'
  ) => {
    if (e.touches.length > 0) {
      trayDragStartYRef.current = e.touches[0].clientY;
      trayDragTargetRef.current = tray;
    }
  };

  const handleTrayTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length > 0) {
      updateTraySwipeDelta(e.touches[0].clientY);
    }
  };

  const showInspireModalForMe =
    !isSpectator &&
    gameState.phase === 'CONTACT_INSPIRE' &&
    gameState.contactState?.promptPlayerId === mySeat;

  const showInspireWaitingForOpp =
    !isSpectator &&
    gameState.phase === 'CONTACT_INSPIRE' &&
    gameState.contactState?.promptPlayerId === oppSeat;

  const showHandChoiceModalForMe =
    !isSpectator &&
    gameState.phase === 'PENDING_HAND_CHOICE' &&
    Boolean(gameState.pendingHandChoice) &&
    (gameState.pendingHandChoice?.playerId
      ? gameState.pendingHandChoice.playerId === mySeat
      : gameState.turnPlayerId === mySeat);

  const activeClashLaneForModal = gameState.contactState?.activeLane;
  const myCharacterInClashLane = activeClashLaneForModal
    ? me.adventureArea[activeClashLaneForModal].character
    : null;
  const oppCharacterInClashLane = activeClashLaneForModal
    ? opp.adventureArea[activeClashLaneForModal].character
    : null;

  const myOpenEligibleBoostScenes = me.sceneArea.filter(
    (sc) => checkSceneInspireEligibility(sc, myCharacterInClashLane).eligible
  ).length;
  const oppOpenEligibleBoostScenes = opp.sceneArea.filter(
    (sc) => checkSceneInspireEligibility(sc, oppCharacterInClashLane).eligible
  ).length;

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const activeStepIndex = (() => {
    if (gameState.phase === 'VS_INTRO' || gameState.phase === 'MULLIGAN') return 0;
    if (
      gameState.phase === 'CONTACT_INSPIRE' ||
      gameState.phase === 'CONTACT_RESOLUTION' ||
      gameState.phase === 'CLASH_HOLD' ||
      gameState.phase === 'BREAKTHROUGH_CHOICE' ||
      gameState.phase === 'REVEAL_HOLD'
    ) {
      return 2;
    }
    if (
      gameState.phase === 'END_PHASE' ||
      gameState.pendingHandChoice?.choiceType === 'END_PHASE_HAND_LIMIT' ||
      gameState.pendingTarget?.sourceOrigin === 'DELAYED_TRIGGER'
    ) {
      return 3;
    }
    return 1;
  })();

  const canActivateMyMane =
    isMyTurn &&
    gameState.phase === 'MAIN_PHASE' &&
    !(me.maneAbilityUsedThisTurn || me.leaderAbilityUsedThisTurn) &&
    hasManeActivatedAbility(myMane);

  const currentActingCard: CardDefinition | null =
    hoveredActingCard ||
    selectedHandCard ||
    gameState.pendingTarget?.sourceCard ||
    gameState.pendingHandChoice?.sourceCard ||
    gameState.lastActionBanner?.card ||
    myMane ||
    null;

  const currentActingCaption = hoveredActingCard
    ? `${hoveredActingCard.name} — ${cleanCardText(hoveredActingCard.effectText) || 'No special text'}`
    : selectedHandCard
    ? `Selected: ${selectedHandCard.name} (${cleanCardText(selectedHandCard.effectText) || 'Play to lane'})`
    : gameState.pendingTarget
    ? gameState.pendingTarget.promptText
    : gameState.lastActionBanner
    ? `${gameState.lastActionBanner.title}: ${gameState.lastActionBanner.subtitle}`
    : 'Hover or click any card to preview its rules & effects';

  const renderPrimaryActionControl = (compact = false) => {
    if (isSpectator) {
      return <span className="timeline-wait-pill">👁️ Spectating</span>;
    }

    if (isMyPendingTargetTurn && gameState.pendingTarget) {
      return (
        <div className="timeline-cta-cluster">
          {!compact && (
            <span className="timeline-target-prompt">🎯 {gameState.pendingTarget.promptText}</span>
          )}
          <button
            type="button"
            className="primary-cta-btn secondary"
            onClick={() => sendAction('CANCEL_TARGET')}
          >
            ✕ Cancel
          </button>
        </div>
      );
    }

    if (!isMyTurn) {
      return (
        <span className="timeline-wait-pill opp">
          ⏳ {opp.displayName}&apos;s Turn
        </span>
      );
    }

    if (gameState.phase === 'BREAKTHROUGH_CHOICE') {
      return (
        <div className="timeline-cta-cluster">
          {canProgressStory && (
            <button
              type="button"
              className="primary-cta-btn primary"
              onClick={() => sendAction('BREAKTHROUGH_CHOICE', { choice: 'PROGRESS_STORY' })}
            >
              🔮 Story ({me.storyProgress + 1}/4)
            </button>
          )}
          {nextOpponentPlanStage && (
            <button
              type="button"
              className="primary-cta-btn gold"
              onClick={() => sendAction('BREAKTHROUGH_CHOICE', { choice: 'INTERVENE_PLAN' })}
            >
              ⚡ Intervene Plan {nextOpponentPlanStage.stage}
            </button>
          )}
        </div>
      );
    }

    if (gameState.phase === 'MAIN_PHASE') {
      if (
        selectedHandCard &&
        String(selectedHandCard.type || '').trim().toLowerCase() === 'event'
      ) {
        return (
          <button
            type="button"
            className="primary-cta-btn primary"
            onClick={() => {
              sendAction('PLAY_CARD', { cardId: selectedHandCard.id });
              setSelectedHandCardId(null);
            }}
          >
            ✨ Use {selectedHandCard.name}
          </button>
        );
      }

      if (selectedHandCard) {
        return (
          <span className="timeline-wait-pill hint">
            👆 {compact ? 'Tap lane to play' : `Click or drag ${selectedHandCard.name} to a lane`}
          </span>
        );
      }

      return (
        <button
          type="button"
          className={`primary-cta-btn ${gameState.turnNumber > 1 ? 'primary' : 'gold'}`}
          onClick={() => sendAction('START_CONTACT')}
        >
          {gameState.turnNumber > 1 ? '⚔️ Contact Phase' : '⏭️ Pass Turn 1'}
        </button>
      );
    }

    return <span className="timeline-wait-pill">✨ Resolving...</span>;
  };

  const renderLaneStrip = (player: PlayerState, isOpponent: boolean) => {
    const ownerSide: 'SELF' | 'OPPONENT' = isOpponent ? 'OPPONENT' : 'SELF';
    const activeCardForDrop = activeDraggedCard;
    const isEventDrag =
      !isOpponent &&
      isMyTurn &&
      gameState.phase === 'MAIN_PHASE' &&
      activeCardForDrop &&
      String(activeCardForDrop.type || '').trim().toLowerCase() === 'event';

    return (
      <div
        className={`lane-strip-band ${isOpponent ? 'opponent-band' : 'self-band'} ${
          isEventDrag && dragOverField ? 'event-drop-active' : ''
        }`}
        onDragOver={(e) => {
          if (isEventDrag) {
            e.preventDefault();
            if (!dragOverField) setDragOverField(true);
          }
        }}
        onDragLeave={() => {
          if (dragOverField) setDragOverField(false);
        }}
        onDrop={(e) => {
          if (isEventDrag) {
            handleFieldDrop(e);
          }
        }}
      >
        <div className="adventure-area-row">
          {(['left', 'center', 'right'] as const).map((laneKey) => {
            const slot = player.adventureArea[laneKey];
            const hasActedThisTurn = player.actedLanesThisTurn?.includes(laneKey);
            const canTapAdventure =
              !isOpponent &&
              isMyTurn &&
              gameState.phase === 'MAIN_PHASE' &&
              slot.character !== null &&
              !slot.isExhausted &&
              hasAdventureTapAbility(slot);

            const isPendingAbilityTarget =
              isMyPendingTargetTurn &&
              gameState.pendingTarget?.validTargets.some(
                (t) => t.owner === ownerSide && t.lane === laneKey
              );

            const activeCard = selectedHandCard || activeDraggedCard;
            const selectedType = String(activeCard?.type || '').trim().toLowerCase();
            const isDeployTarget =
              !isOpponent &&
              isMyTurn &&
              gameState.phase === 'MAIN_PHASE' &&
              activeCard &&
              ((isDeployableCharacterCard(activeCard) && slot.character === null) ||
                (selectedType === 'item' && canItemAdornCharacter(activeCard, slot.character)));

            const isTargetable = Boolean(isPendingAbilityTarget || isDeployTarget);

            const isActiveClashLane =
              (gameState.phase === 'CONTACT_INSPIRE' || gameState.phase === 'BREAKTHROUGH_CHOICE') &&
              gameState.contactState?.activeLane === laneKey;

            const isSpotlightLane =
              spotlightBanner &&
              spotlightBanner.actorId === player.id &&
              spotlightBanner.lane === laneKey;

            const details = slot.character
              ? computeClientInspirationDetails(gameState, player, laneKey)
              : null;
            const totalBonus = details ? details.totalInspiration - details.baseInspiration : 0;

            return (
              <div
                key={laneKey}
                className={`adventure-slot ${isOpponent ? 'opponent-slot' : 'self-slot'} ${
                  isTargetable ? 'targetable' : ''
                } ${isActiveClashLane ? 'active-lane-glow' : ''} ${
                  isSpotlightLane ? 'lane-spotlight-pulse' : ''
                }`}
                onClick={() => handleAdventureSlotClick(ownerSide, laneKey)}
                onDragOver={(e) => {
                  if (isDeployTarget || isEventDrag) {
                    e.preventDefault();
                  }
                }}
                onDrop={(e) => {
                  if (isDeployTarget) {
                    handleFieldDrop(e, laneKey);
                  } else if (isEventDrag) {
                    handleFieldDrop(e);
                  }
                }}
                onMouseEnter={() => slot.character && setHoveredActingCard(slot.character)}
                onContextMenu={(e) => handleContextMenu(e, slot.character)}
                onTouchStart={() => handleTouchStartInspect(slot.character)}
                onTouchEnd={handleTouchEndInspect}
              >
                {isSpotlightLane && spotlightBanner?.comicWord && (
                  <div key={spotlightBanner.id} className="comic-burst-badge">
                    {spotlightBanner.comicWord}
                  </div>
                )}

                {slot.character && details ? (
                  <>
                    <div
                      className={`total-power-above-badge ${totalBonus > 0 ? 'buffed' : ''}`}
                      title="Click to view Inspiration & Passive Aura breakdown"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPowerBreakdown(details);
                      }}
                    >
                      <span>⚡ Inspo {details.totalInspiration}</span>
                      <span className="power-subscript-info">
                        {totalBonus > 0 ? `+${totalBonus} ⓘ` : 'ⓘ'}
                      </span>
                    </div>

                    <div
                      className={`deployed-char-card ${
                        slot.isExhausted ? 'exhausted' : ''
                      } ${getCardFoilClass(slot.character)}`}
                    >
                      <img src={slot.character.imageUrl} alt={slot.character.name} />
                      {slot.items.length > 0 && (
                        <div
                          className="item-count-tag"
                          title="Click to inspect adorned Item card"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectedCard(slot.items[0]);
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setInspectedCard(slot.items[0]);
                          }}
                        >
                          🗡️ {slot.items[0].name}
                        </div>
                      )}
                      {slot.preventRetireInContact && (
                        <div
                          className="item-count-tag"
                          style={{
                            top: slot.items.length > 0 ? '24px' : '4px',
                            borderColor: '#fde047',
                          }}
                        >
                          🛡️ Contact Shield
                        </div>
                      )}
                      {(hasActedThisTurn || slot.isExhausted) && (
                        <div
                          className="item-count-tag"
                          style={{
                            top: 'auto',
                            bottom: '4px',
                            left: '4px',
                            right: 'auto',
                            color: '#fde047',
                          }}
                        >
                          {slot.isExhausted ? 'Tapped ↷' : 'Acted ✓'}
                        </div>
                      )}
                      {((slot.treats || 0) > 0 || (slot.presents?.length || 0) > 0) && (
                        <div className="keyword-counter-strip">
                          {(slot.treats || 0) > 0 && (
                            <span className="keyword-pill-badge">🍬 {slot.treats}</span>
                          )}
                          {(slot.presents?.length || 0) > 0 && (
                            <span className="keyword-pill-badge">🎁 {slot.presents!.length}</span>
                          )}
                        </div>
                      )}
                    </div>

                    {canTapAdventure && (
                      <button
                        type="button"
                        className="adventure-tap-btn"
                        title={cleanCardText(slot.character.effectText || slot.items[0]?.effectText)}
                        onClick={(e) => {
                          e.stopPropagation();
                          sendAction('ACTIVATE_ADVENTURE', { laneIndex: laneKey });
                        }}
                      >
                        ↷ Adventure
                      </button>
                    )}
                  </>
                ) : (
                  <span className="slot-empty-label">
                    {isTargetable
                      ? '✨ Play Here'
                      : isEventDrag
                      ? '✨ Drop Event'
                      : `${laneKey.toUpperCase()} LANE`}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderStoryAndRetireBand = (
    player: PlayerState,
    isOpponent: boolean,
    inDrawer = false,
    hideManeInTray = false
  ) => {
    const maneCard = player.maneCharacter || player.leader || null;
    return (
      <div className="mid-story-retire-row">
        {!hideManeInTray && (
          <div
            className={`side-portrait-zone ${
              player.storyProgress === 0 ? 'mane-start-pointer' : ''
            }`}
            title={`${player.displayName}'s Mane Character (Story Progress: ${player.storyProgress}/4)`}
            onClick={() => maneCard && setInspectedCard(maneCard)}
            onContextMenu={(e) => handleContextMenu(e, maneCard)}
          >
            <img
              src={maneCard?.imageUrl || CARD_BACK_URL}
              alt={maneCard?.name || 'Mane Character'}
            />
            <span className="zone-caption">
              {player.storyProgress === 0 ? '👑 Mane (Start)' : 'Mane'}
            </span>
          </div>
        )}

        <div className="story-four-strip">
          {player.storyStages.map((st) => {
            const isNextSequentialPlan =
              isOpponent &&
              nextOpponentPlanStage &&
              nextOpponentPlanStage.stage === st.stage &&
              !st.isPlanRevealed;
            const isCurrentStoryPointer = player.storyProgress === st.stage;

            return (
              <div
                key={st.stage}
                className={`story-stage-box ${
                  st.isStoryCompleted ? 'story-unlocked' : 'story-locked'
                }`}
                onMouseEnter={() => st.storyCard && setHoveredActingCard(st.storyCard)}
                onClick={() => {
                  if (st.storyCard) {
                    setInspectedCard(st.storyCard);
                  }
                }}
                onContextMenu={(e) => handleContextMenu(e, st.storyCard)}
                onTouchStart={() => handleTouchStartInspect(st.storyCard)}
                onTouchEnd={handleTouchEndInspect}
              >
                {st.storyCard?.imageUrl ? (
                  <>
                    <img src={st.storyCard.imageUrl} alt={st.storyCard.name} />
                    {st.isStoryCompleted ? (
                      <span className="story-unlocked-badge">✨ Stage {st.stage}</span>
                    ) : (
                      <span className="story-stage-label-pill">Stage {st.stage}</span>
                    )}
                  </>
                ) : (
                  <div className="story-uncompleted-overlay">
                    <img
                      src={CARD_BACK_URL}
                      alt={`Story Stage ${st.stage}`}
                      className="rotated-story-back-img"
                    />
                    <span className="story-stage-label-pill">Story {st.stage}</span>
                  </div>
                )}

                {isCurrentStoryPointer && maneCard?.imageUrl && (
                  <div
                    className="story-mane-pointer"
                    title={`${player.displayName}'s current Story Stage (${st.stage}/4)`}
                  >
                    <img src={maneCard.imageUrl} alt={maneCard.name} />
                  </div>
                )}

                {st.planCard && !st.isPlanRevealed && (
                  <div
                    className={`plan-card-overlay ${
                      isNextSequentialPlan && gameState.phase === 'BREAKTHROUGH_CHOICE' && isMyTurn
                        ? 'intervene-target'
                        : ''
                    }`}
                    title={`Story Stage ${st.stage} Face-Down Plan`}
                  >
                    <img src={CARD_BACK_URL} alt="Plan Card" className="kayou-card-back-img" />
                    <span className="plan-tag-badge">Plan {st.stage}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {!hideManeInTray && (
          <div
            className="side-portrait-zone retirement-pile-zone"
            title="Click or Right-Click to view Retirement Area"
            onClick={() => openRetirementModal(player)}
            onContextMenu={(e) => {
              e.preventDefault();
              openRetirementModal(player);
            }}
          >
            {player.retirement.length > 0 ? (
              <>
                <img
                  src={player.retirement[player.retirement.length - 1].imageUrl}
                  alt="Retirement Area Top"
                />
                <span className="retirement-inspect-pill">🔍 View</span>
              </>
            ) : (
              <span className="slot-empty-label">Empty</span>
            )}
            <span className="zone-caption">Retire ({player.retirement.length})</span>
          </div>
        )}
      </div>
    );
  };

  const renderSceneAndDecksBand = (
    player: PlayerState,
    inDrawer = false,
    compactDecks = false
  ) => {
    return (
      <div className="resource-deck-row">
        {compactDecks ? (
          <span className="mobile-deck-count-chip" title="Scene Deck Remaining">
            🌈 Deck {player.sceneDeck.length}
          </span>
        ) : (
          <div className="side-portrait-zone" title="Scene Deck (Force of Harmony)">
            <div className="deck-pile-wrapper">
              <img src={CARD_BACK_URL} alt="Scene Deck" className="kayou-card-back-img" />
              <span className="deck-count-pill">{player.sceneDeck.length}</span>
            </div>
            <span className="zone-caption">Harmony Deck</span>
          </div>
        )}

        <div className="scene-area-tray">
          {player.sceneArea.length === 0 ? (
            <span className="slot-empty-label" style={{ margin: '0 auto' }}>
              Harmony / Scene Area (0/0)
            </span>
          ) : (
            player.sceneArea.map((sc, idx) => {
              const exhausted = Boolean(sc.isExhausted);
              const faceUp = sc.isFaceUp !== false;
              return (
                <div
                  key={`${sc.card.id}-${idx}`}
                  className={`scene-card-slot ${exhausted ? 'exhausted' : ''} ${
                    faceUp ? getCardFoilClass(sc.card) : ''
                  }`}
                  onMouseEnter={() => faceUp && setHoveredActingCard(sc.card)}
                  onClick={() => {
                    if (faceUp) setInspectedCard(sc.card);
                  }}
                  onContextMenu={(e) => handleContextMenu(e, faceUp ? sc.card : null)}
                  onTouchStart={() => handleTouchStartInspect(faceUp ? sc.card : null)}
                  onTouchEnd={handleTouchEndInspect}
                >
                  {faceUp && sc.card.imageUrl ? (
                    <img src={sc.card.imageUrl} alt={sc.card.name} />
                  ) : (
                    <>
                      <img src={CARD_BACK_URL} alt="Face-Down Scene" className="kayou-card-back-img" />
                      <span className="scene-status-tag">Face-Down</span>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        {compactDecks ? (
          <span className="mobile-deck-count-chip" title="Main Deck Remaining">
            🃏 Deck {player.mainDeck.length}
          </span>
        ) : (
          <div className="side-portrait-zone" title="Main Deck">
            <div className="deck-pile-wrapper">
              <img src={CARD_BACK_URL} alt="Main Deck" className="kayou-card-back-img" />
              <span className="deck-count-pill">{player.mainDeck.length}</span>
            </div>
            <span className="zone-caption">Main Deck</span>
          </div>
        )}
      </div>
    );
  };

  const renderDesktopPlaymatHalf = (player: PlayerState, isOpponent: boolean) => {
    const untappedHarmony = player.sceneArea.filter((s) => !Boolean(s.isExhausted)).length;
    const isPlayersTurn = gameState.turnPlayerId === player.id;

    const hudHeader = (
      <div className="player-hud-bar">
        <div>
          <strong>{isOpponent ? `👑 ${player.displayName}` : `✨ ${player.displayName}`}</strong>
          {isPlayersTurn && <span className="active-turn-mat-badge">Active</span>}
        </div>
        <div className="hud-pills">
          {player.nextCardCostDiscount && (
            <span
              className="hud-pill"
              style={{ background: '#fef08a', borderColor: '#f59e0b', color: '#78350f' }}
            >
              🏷️ -{player.nextCardCostDiscount.amount} Cost
            </span>
          )}
          <span className="hud-pill story-pill">📖 Story {player.storyProgress}/4</span>
          <span className="hud-pill">
            🌈 Harmony {untappedHarmony}/{player.sceneArea.length}
          </span>
          <span className="hud-pill">🃏 Hand {player.hand.length}</span>
        </div>
      </div>
    );

    if (isOpponent) {
      return (
        <div
          className={`playmat-player-board opponent-board ${
            isPlayersTurn ? 'is-active-turn' : ''
          }`}
        >
          {hudHeader}
          <div className="playmat-zone-band middle-band">
            {renderStoryAndRetireBand(player, true, false)}
          </div>
          <div className="playmat-zone-band scenes-band">
            {renderSceneAndDecksBand(player, false, false)}
          </div>
          <div className="playmat-zone-band lanes-band">{renderLaneStrip(player, true)}</div>
        </div>
      );
    }

    return (
      <div
        className={`playmat-player-board self-board ${isPlayersTurn ? 'is-active-turn' : ''}`}
      >
        <div className="playmat-zone-band lanes-band">{renderLaneStrip(player, false)}</div>
        <div className="playmat-zone-band scenes-band">
          {renderSceneAndDecksBand(player, false, false)}
        </div>
        <div className="playmat-zone-band middle-band">
          {renderStoryAndRetireBand(player, false, false)}
        </div>
        {hudHeader}
      </div>
    );
  };

  const renderMobileTrayContents = (player: PlayerState, isOpponent: boolean) => {
    const untappedHarmony = player.sceneArea.filter((s) => !Boolean(s.isExhausted)).length;
    return (
      <>
        <div className="mobile-drawer-focus-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '12px' }}>
              {isOpponent ? `👑 Rival: ${player.displayName}` : `✨ You: ${player.displayName}`}
            </strong>
            <span className="mobile-mini-stat">📖 Story {player.storyProgress}/4</span>
            <span className="mobile-mini-stat">
              🌈 Harmony {untappedHarmony}/{player.sceneArea.length}
            </span>
          </div>
          <button
            type="button"
            className="action-bar-btn secondary"
            style={{ padding: '2px 8px', fontSize: '10.5px' }}
            onClick={() => setOpenMobileDrawer('NONE')}
          >
            ✕
          </button>
        </div>

        <div className="mobile-tray-content-row">
          <div className="sidebar-pane-label" style={{ paddingLeft: '2px' }}>
            📖 Story Stages ({player.storyProgress}/4)
          </div>
          {renderStoryAndRetireBand(player, isOpponent, true, true)}

          <div className="sidebar-pane-label" style={{ paddingLeft: '2px', marginTop: '2px' }}>
            🌈 Force of Harmony / Scenes ({untappedHarmony} Untapped / {player.sceneArea.length} Total)
          </div>
          {renderSceneAndDecksBand(player, true, true)}
        </div>
      </>
    );
  };

  const renderRetirementSideDrawer = (
    player: PlayerState,
    sideClass: 'left-drawer' | 'right-drawer',
    ownerLabel: string,
    isOpen: boolean
  ) => {
    const reversedCards = [...player.retirement].reverse();
    return (
      <div className={`retire-side-drawer ${sideClass} ${isOpen ? 'open' : ''}`}>
        <div className="retire-drawer-owner-banner">
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span className="retire-drawer-owner-tag">{ownerLabel}</span>
            <strong style={{ fontSize: '12.5px' }}>
              {player.displayName} ({player.retirement.length})
            </strong>
          </div>
          <div style={{ display: 'flex', gap: '4px' }}>
            {player.retirement.length > 0 && (
              <button
                type="button"
                className="action-bar-btn secondary"
                style={{ padding: '3px 7px', fontSize: '10px' }}
                onClick={() => openRetirementModal(player)}
              >
                Grid
              </button>
            )}
            <button
              type="button"
              className="action-bar-btn secondary"
              style={{ padding: '3px 8px', fontSize: '10.5px' }}
              onClick={() => setOpenRetireSide('NONE')}
            >
              ✕
            </button>
          </div>
        </div>

        {reversedCards.length === 0 ? (
          <div style={{ textAlign: 'center', color: '#e9d5ff', fontSize: '12px', padding: '16px 6px' }}>
            No retired cards for {player.displayName} yet.
          </div>
        ) : (
          <div className="retire-drawer-cards-list">
            {reversedCards.map((card, idx) => (
              <div
                key={`${card.id}-${idx}`}
                className={`retire-drawer-mini-card ${getCardFoilClass(card)}`}
                onClick={() => setInspectedCard(card)}
              >
                <img src={card.imageUrl || CARD_BACK_URL} alt={card.name} />
                <span className="retirement-card-name">{card.name}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const winnerPlayer = gameState.winnerId ? gameState.players[gameState.winnerId] : null;
  const winnerMane = winnerPlayer ? winnerPlayer.maneCharacter || winnerPlayer.leader || null : null;
  const actionLogs = gameState.actionLog || [];
  const debugTraces = gameState.debugTrace || [];
  const delayedTriggers = gameState.delayedTriggers || [];
  const myReward = !isSpectator ? gameState.rewardSummary?.[mySeat] : undefined;

  const isAttackerInContact = gameState.turnPlayerId === mySeat;
  const myEligibleBoostCount = myOpenEligibleBoostScenes;
  const oppEligibleBoostCount = oppOpenEligibleBoostScenes;

  return (
    <div
      className={`kayou-playmat-wrapper ${
        isOneHandMobile ? 'mobile-one-hand-layout' : 'desktop-three-col-layout'
      }`}
    >
      {isReconnecting && (
        <div className="reconnecting-banner">
          🔄 Connection interrupted — Reconnecting to match room...
        </div>
      )}

      {gameState.phase !== 'WAITING_FOR_PLAYERS' &&
        gameState.phase !== 'GAME_OVER' &&
        opp.isConnected === false && (
          <div className="opponent-disconnected-banner">
            ⚠️ {opp.displayName} disconnected — Waiting up to 3:00 for them to reconnect...
          </div>
        )}

      {cardFlightToast && (
        <div key={cardFlightToast.id} className="card-flight-toast">
          <img src={CARD_BACK_URL} alt="Card Motion" />
          <span>
            {cardFlightToast.kind === 'DRAW'
              ? `🃏 ${gameState.players[cardFlightToast.playerId]?.displayName} drew ${cardFlightToast.count} card${
                  cardFlightToast.count === 1 ? '' : 's'
                }!`
              : cardFlightToast.kind === 'DISCARD'
              ? `🪦 Discarded ${cardFlightToast.cardName || `${cardFlightToast.count} card(s)`}`
              : `🪦 ${cardFlightToast.cardName} retired`}
          </span>
        </div>
      )}

      {spotlightBanner && (
        <div className="action-spotlight-banner">
          {spotlightBanner.card?.imageUrl && (
            <img src={spotlightBanner.card.imageUrl} alt={spotlightBanner.card.name} />
          )}
          <div>
            <div
              style={{
                fontSize: '12px',
                fontWeight: 900,
                color: '#fde047',
                textTransform: 'uppercase',
              }}
            >
              {spotlightBanner.comicWord && (
                <span className="spotlight-comic-tag">{spotlightBanner.comicWord}</span>
              )}
              {spotlightBanner.title}
            </div>
            <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#fce7f3', marginTop: '3px' }}>
              {spotlightBanner.subtitle}
            </div>
          </div>
        </div>
      )}

      {isOneHandMobile && isMobileLogOpen && (
        <div className="action-log-drawer-overlay">
          <div className="action-log-drawer">
            <div className="action-log-drawer-header">
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => setLogTab('LOG')}
                  style={{
                    background: logTab === 'LOG' ? '#fde047' : 'rgba(255,255,255,0.12)',
                    color: logTab === 'LOG' ? '#4a148c' : '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '2px 8px',
                    fontWeight: 900,
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                >
                  📜 Log ({actionLogs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLogTab('DEBUG')}
                  style={{
                    background: logTab === 'DEBUG' ? '#fde047' : 'rgba(255,255,255,0.12)',
                    color: logTab === 'DEBUG' ? '#4a148c' : '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '2px 8px',
                    fontWeight: 900,
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                >
                  🐞 Debug ({debugTraces.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileLogOpen(false)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#fff',
                  cursor: 'pointer',
                  fontWeight: 900,
                }}
              >
                ✕
              </button>
            </div>
            <div className="action-log-entries">
              {logTab === 'LOG'
                ? actionLogs.map((entry) => (
                    <div key={entry.id} className={`action-log-item cat-${entry.category}`}>
                      <strong style={{ color: '#fde047' }}>
                        [T{entry.turn}] {entry.actor}:
                      </strong>{' '}
                      <span>{entry.text}</span>
                    </div>
                  ))
                : debugTraces.map((dbg: any) => (
                    <div key={dbg.id} className="action-log-item cat-EFFECT" style={{ fontSize: '10.8px' }}>
                      <div style={{ color: '#fde047', fontWeight: 900 }}>
                        [T{dbg.turn} • {dbg.phase}] {dbg.cardName} ({dbg.status})
                      </div>
                      <div>{dbg.notes}</div>
                    </div>
                  ))}
              <div ref={logEndRef} />
            </div>
          </div>
        </div>
      )}

      {turnBannerText && gameState.phase !== 'REVEAL_HOLD' && gameState.phase !== 'CLASH_HOLD' && (
        <div className="turn-transition-banner-overlay">
          <div className="turn-transition-banner">{turnBannerText}</div>
        </div>
      )}

      {gameState.phase === 'VS_INTRO' && (() => {
        const chooserId: '0' | '1' = gameState.chooserId || gameState.firstPlayerId;
        const chooserName = gameState.players[chooserId]?.displayName || 'Duelist';
        const isMyChoice =
          !isSpectator && chooserId === mySeat && !gameState.firstPlayerChosen;
        const p0Mane = gameState.players['0'].maneCharacter || gameState.players['0'].leader;
        const p1Mane = gameState.players['1'].maneCharacter || gameState.players['1'].leader;

        return (
          <div className="vs-intro-overlay">
            <div className="vs-fighters-stage">
              <div className="vs-fighter-card">
                {wheelSettled && chooserId === '0' ? (
                  <div className="vs-first-crown">👑 Chooses Play/Draw!</div>
                ) : (
                  <div className="vs-first-crown-placeholder" />
                )}
                <div className="vs-player-name" style={{ color: '#7dd3fc' }}>
                  {gameState.players['0'].displayName}
                </div>
                <img
                  src={p0Mane?.imageUrl}
                  alt={p0Mane?.name}
                />
                <div className="vs-leader-name">{p0Mane?.name}</div>
              </div>

              <div className="spin-wheel-arena">
                <div className="spin-wheel-pointer" />
                <div className="spin-wheel-disc" style={{ transform: `rotate(${wheelAngle}deg)` }}>
                  <span className="wheel-slice-label slice-p0">
                    {gameState.players['0'].displayName}
                  </span>
                  <span className="wheel-slice-label slice-p1">
                    {gameState.players['1'].displayName}
                  </span>
                  <div className="spin-wheel-hub">VS</div>
                </div>
              </div>

              <div className="vs-fighter-card">
                {wheelSettled && chooserId === '1' ? (
                  <div className="vs-first-crown">👑 Chooses Play/Draw!</div>
                ) : (
                  <div className="vs-first-crown-placeholder" />
                )}
                <div className="vs-player-name" style={{ color: '#f9a8d4' }}>
                  {gameState.players['1'].displayName}
                </div>
                <img
                  src={p1Mane?.imageUrl}
                  alt={p1Mane?.name}
                />
                <div className="vs-leader-name">{p1Mane?.name}</div>
              </div>
            </div>

            {wheelSettled ? (
              isMyChoice ? (
                <div className="vs-choice-controls">
                  <div className="vs-first-banner">
                    👑 You won the choice! Play First or Go Second? ({secondsLeft}s)
                  </div>
                  <div className="vs-choice-buttons">
                    <button
                      type="button"
                      className="action-bar-btn gold vs-choice-btn"
                      onClick={() => sendAction('CHOOSE_FIRST_PLAYER', { goFirst: true })}
                    >
                      🚀 Go First (Skip T1 Draw/Attack)
                    </button>
                    <button
                      type="button"
                      className="action-bar-btn primary vs-choice-btn"
                      onClick={() => sendAction('CHOOSE_FIRST_PLAYER', { goFirst: false })}
                    >
                      🃏 Go Second (Draw &amp; Attack T1)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="vs-first-banner">
                  ⏳ Waiting for <strong>{chooserName}</strong> to choose Play First or Go Second...
                </div>
              )
            ) : (
              <div className="vs-first-banner">
                🎡 Spinning 50/50 Wheel to Select Play/Draw Chooser...
              </div>
            )}
          </div>
        );
      })()}

      {gameState.phase === 'MULLIGAN' && !isSpectator && (
        <div className="mulligan-overlay">
          <h2 className="mulligan-title">✨ Opening Hand Mulligan</h2>
          <p className="mulligan-subtitle">
            {me.mulliganStatus === 'PENDING'
              ? 'Right-click or long-press any card to inspect. Keep hand or perform 1 full mulligan:'
              : `Waiting for ${opp.displayName} to keep or mulligan...`}
          </p>

          <div className="mulligan-hand-row">
            {me.hand.map((c, idx) => (
              <div
                key={`${c.id}-${idx}`}
                className={`mulligan-card-slot ${getCardFoilClass(c)}`}
                onContextMenu={(e) => handleContextMenu(e, c)}
                onTouchStart={() => handleTouchStartInspect(c)}
                onTouchEnd={handleTouchEndInspect}
              >
                <img src={c.imageUrl} alt={c.name} />
              </div>
            ))}
          </div>

          {me.mulliganStatus === 'PENDING' && (
            <div style={{ display: 'flex', gap: '14px' }}>
              <button
                type="button"
                className="action-bar-btn primary"
                style={{ fontSize: '14px', padding: '10px 24px' }}
                onClick={() => sendAction('MULLIGAN_DECISION', { doMulligan: false })}
              >
                ✅ Keep Hand
              </button>
              <button
                type="button"
                className="action-bar-btn gold"
                style={{ fontSize: '14px', padding: '10px 24px' }}
                onClick={() => sendAction('MULLIGAN_DECISION', { doMulligan: true })}
              >
                🔄 Mulligan (Draw 5 New)
              </button>
            </div>
          )}
        </div>
      )}

      {showHandChoiceModalForMe && gameState.pendingHandChoice && (
        <div className="inspector-backdrop">
          <div className="hand-choice-modal">
            <h3 style={{ margin: 0, color: '#fde047', fontSize: '20px' }}>
              ✨ {gameState.pendingHandChoice.sourceCard.name} — Decision Required
            </h3>
            <p style={{ margin: 0, fontSize: '14px', color: '#fbcfe8', textAlign: 'center' }}>
              {gameState.pendingHandChoice.promptText}
            </p>

            {gameState.pendingHandChoice.choiceType === 'TOP_OR_BOTTOM_DECK' ? (
              <>
                <div className="hand-choice-grid">
                  {gameState.pendingHandChoice.candidateCards.map((card, idx) => (
                    <div
                      key={`${card.id}-${idx}`}
                      className={`hand-choice-card picked ${getCardFoilClass(card)}`}
                      onContextMenu={(e) => handleContextMenu(e, card)}
                    >
                      <img src={card.imageUrl || CARD_BACK_URL} alt={card.name} />
                      <span style={{ fontSize: '11.5px', fontWeight: 900, textAlign: 'center' }}>
                        {card.name} ({card.id})
                      </span>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="action-bar-btn gold"
                    style={{ fontSize: '14px', padding: '11px 24px' }}
                    onClick={() => sendAction('RESOLVE_HAND_CHOICE', { selectedIndices: [0] })}
                  >
                    ⬆️ Put on Top of Deck
                  </button>
                  <button
                    type="button"
                    className="action-bar-btn primary"
                    style={{ fontSize: '14px', padding: '11px 24px' }}
                    onClick={() => sendAction('RESOLVE_HAND_CHOICE', { selectedIndices: [1] })}
                  >
                    ⬇️ Put on Bottom of Deck
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="hand-choice-grid">
                  {gameState.pendingHandChoice.candidateCards.map((card, idx) => {
                    const isPicked = pickedChoiceIndices.includes(idx);
                    const validList = gameState.pendingHandChoice!.validIndices;
                    const isValidChoice = !validList || validList.includes(idx);

                    return (
                      <div
                        key={`${card.id}-${idx}`}
                        className={`hand-choice-card ${
                          isValidChoice ? 'valid-choice' : 'invalid-choice'
                        } ${isPicked ? 'picked' : ''} ${getCardFoilClass(card)}`}
                        onClick={() => {
                          if (!isValidChoice) return;
                          const maxNeeded = gameState.pendingHandChoice!.count;
                          if (isPicked) {
                            setPickedChoiceIndices((prev) => prev.filter((i) => i !== idx));
                          } else if (maxNeeded === 1) {
                            setPickedChoiceIndices([idx]);
                          } else if (pickedChoiceIndices.length < maxNeeded) {
                            setPickedChoiceIndices((prev) => [...prev, idx]);
                          }
                        }}
                        onContextMenu={(e) => handleContextMenu(e, card)}
                      >
                        <img src={card.imageUrl || CARD_BACK_URL} alt={card.name} />
                        <span style={{ fontSize: '11px', fontWeight: 800, textAlign: 'center' }}>
                          {isPicked
                            ? '✅ Selected'
                            : isValidChoice
                            ? `${card.name} (${card.id})`
                            : 'Not Eligible'}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="action-bar-btn gold modal-sticky-confirm-btn"
                  disabled={pickedChoiceIndices.length < gameState.pendingHandChoice.count}
                  onClick={() =>
                    sendAction('RESOLVE_HAND_CHOICE', { selectedIndices: pickedChoiceIndices })
                  }
                >
                  Confirm Selection ({pickedChoiceIndices.length}/{gameState.pendingHandChoice.count}) ✓
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {showInspireModalForMe && gameState.contactState && (
        <div className="inspector-backdrop">
          <div className="inspire-popup-modal">
            <h3 style={{ margin: 0, color: '#fde047', fontSize: '19px', textAlign: 'center' }}>
              ✨ Inspiration Boost — {gameState.contactState.activeLane.toUpperCase()} Lane Contact
            </h3>
            <div style={{ fontSize: '12.5px', color: '#93c5fd', fontWeight: 800, textAlign: 'center' }}>
              {isAttackerInContact
                ? 'Attacker Boost Window: Flip any eligible face-up Scenes face-down, then click Done'
                : 'Defender Boost Window: Flip any eligible face-up Scenes face-down, then click Done'}
            </div>
            <div style={{ fontSize: '13px', color: '#fbcfe8', textAlign: 'center' }}>
              Active Character: <strong>{myCharacterInClashLane?.name || 'None'}</strong>
              <br />
              Current Inspiration: <strong>⚡ {gameState.contactState.attackerPower}</strong> (Attacker) vs{' '}
              <strong>⚡ {gameState.contactState.defenderPower}</strong> (Defender)
            </div>

            <div
              style={{
                display: 'flex',
                gap: '10px',
                flexWrap: 'wrap',
                justifyContent: 'center',
                background: 'rgba(15, 7, 26, 0.55)',
                border: '1.5px solid rgba(253, 224, 71, 0.35)',
                borderRadius: '12px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 800,
              }}
            >
              <span style={{ color: '#6ee7b7' }}>
                ✨ Your Untapped Boost Scenes: <strong>{myEligibleBoostCount}</strong>
              </span>
              <span style={{ color: '#fda4af' }}>
                👑 Rival Untapped Boost Scenes: <strong>{oppEligibleBoostCount}</strong>
              </span>
            </div>

            <div className="inspire-scenes-grid">
              {me.sceneArea.map((sc, idx) => {
                const eligibility = checkSceneInspireEligibility(sc, myCharacterInClashLane);
                return (
                  <div
                    key={`${sc.card.id}-${idx}`}
                    className={`inspire-modal-card ${
                      eligibility.eligible ? 'eligible' : 'ineligible'
                    } ${sc.isFaceUp !== false ? getCardFoilClass(sc.card) : ''}`}
                    onClick={() => {
                      if (eligibility.eligible) sendAction('INSPIRE_SCENE', { sceneIndex: idx });
                    }}
                    onContextMenu={(e) => handleContextMenu(e, sc.isFaceUp !== false ? sc.card : null)}
                    onTouchStart={() => handleTouchStartInspect(sc.isFaceUp !== false ? sc.card : null)}
                    onTouchEnd={handleTouchEndInspect}
                  >
                    <img
                      src={sc.isFaceUp !== false && sc.card.imageUrl ? sc.card.imageUrl : CARD_BACK_URL}
                      alt={sc.card.name}
                    />
                    <span
                      style={{
                        fontSize: '10.5px',
                        fontWeight: 800,
                        textAlign: 'center',
                        color: eligibility.eligible ? '#fde047' : '#d1d5db',
                      }}
                    >
                      {eligibility.eligible ? '✨ Tap to Flip & Boost!' : eligibility.reason}
                    </span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              className="action-bar-btn gold modal-sticky-confirm-btn"
              onClick={() => sendAction('PASS_INSPIRE')}
            >
              Done / Pass Boost ✓
            </button>
          </div>
        </div>
      )}

      {showInspireWaitingForOpp && gameState.contactState && (
        <div
          style={{
            position: 'fixed',
            top: '54px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 8940,
            background: 'rgba(18, 7, 34, 0.94)',
            border: '2px solid #fde047',
            borderRadius: '14px',
            padding: '8px 16px',
            color: '#fff',
            fontSize: '12.5px',
            fontWeight: 800,
            textAlign: 'center',
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.65)',
          }}
        >
          ⏳ Waiting for <strong>{opp.displayName}</strong>&apos;s boost decision (
          <strong>{oppEligibleBoostCount}</strong> untapped boost scene
          {oppEligibleBoostCount === 1 ? '' : 's'} available) • ⚡{' '}
          {gameState.contactState.attackerPower} vs ⚡ {gameState.contactState.defenderPower}
        </div>
      )}

      {gameState.phase === 'CLASH_HOLD' && gameState.lastClashEvent && (
        <div className="clash-showdown-overlay">
          <h2 style={{ color: '#fde047', fontSize: '26px', marginBottom: '18px' }}>
            ⚔️ {gameState.lastClashEvent.lane.toUpperCase()} LANE CONTACT!
          </h2>
          <div className="clash-cards-arena">
            <div
              className={`clash-combatant ${
                gameState.lastClashEvent.outcome === 'ATTACKER_WINS'
                  ? 'winner'
                  : gameState.lastClashEvent.outcome === 'TIE'
                  ? 'tie'
                  : 'loser'
              }`}
            >
              <img
                src={gameState.lastClashEvent.attackerCard.imageUrl}
                alt={gameState.lastClashEvent.attackerCard.name}
              />
              <strong style={{ fontSize: '20px', color: '#fde047' }}>
                ⚡ Inspo {gameState.lastClashEvent.attackerTotalPower}
              </strong>
            </div>

            <div style={{ fontSize: '36px', fontWeight: 900, color: '#f472b6' }}>VS</div>

            <div
              className={`clash-combatant ${
                gameState.lastClashEvent.outcome === 'DEFENDER_WINS'
                  ? 'winner'
                  : gameState.lastClashEvent.outcome === 'TIE'
                  ? 'tie'
                  : 'loser'
              }`}
            >
              <img
                src={gameState.lastClashEvent.defenderCard.imageUrl}
                alt={gameState.lastClashEvent.defenderCard.name}
              />
              <strong style={{ fontSize: '20px', color: '#fde047' }}>
                ⚡ Inspo {gameState.lastClashEvent.defenderTotalPower}
              </strong>
            </div>
          </div>
        </div>
      )}

      {gameState.lastPlanRevealEvent && (
        <div className="inspector-backdrop">
          <div
            className={`plan-reveal-modal ${
              gameState.lastPlanRevealEvent.hasPrePlanTrigger ? 'has-trap' : ''
            }`}
          >
            {gameState.lastPlanRevealEvent.hasPrePlanTrigger && (
              <div className="trap-exclamation-burst">❗ PRE-PLAN TRIGGERED! ❗</div>
            )}

            <img
              src={gameState.lastPlanRevealEvent.revealedCard.imageUrl}
              alt={gameState.lastPlanRevealEvent.revealedCard.name}
              className={`plan-reveal-card-flip ${
                isStoryCard(gameState.lastPlanRevealEvent.revealedCard) ? 'story-landscape' : ''
              }`}
            />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
              <div
                style={{
                  background: gameState.lastPlanRevealEvent.hasPrePlanTrigger
                    ? '#f59e0b'
                    : '#ec4899',
                  color: gameState.lastPlanRevealEvent.hasPrePlanTrigger ? '#4a148c' : '#fff',
                  fontSize: '12px',
                  fontWeight: 900,
                  padding: '3px 12px',
                  borderRadius: '10px',
                  alignSelf: 'flex-start',
                }}
              >
                📖 PLAN INTERVENED — STORY STAGE {gameState.lastPlanRevealEvent.stage}
              </div>

              <h3 style={{ margin: 0, color: '#fbcfe8', fontSize: '21px' }}>
                {gameState.lastPlanRevealEvent.revealedCard.name}
              </h3>

              <p style={{ fontSize: '15px', lineHeight: 1.5, color: '#f3e8ff', margin: 0 }}>
                {cleanCardText(gameState.lastPlanRevealEvent.revealedCard.effectText) ||
                  'No Pre-Plan trigger.'}
              </p>

              {gameState.lastPlanRevealEvent.triggeredEffectSummary && (
                <div
                  style={{
                    background: 'rgba(253, 224, 71, 0.16)',
                    border: '1.5px solid #fde047',
                    borderRadius: '10px',
                    padding: '8px 12px',
                    fontSize: '13.5px',
                    color: '#fde047',
                    fontWeight: 800,
                  }}
                >
                  ⚡ {gameState.lastPlanRevealEvent.triggeredEffectSummary}
                </div>
              )}

              <div style={{ fontSize: '13px', color: '#34d399', fontWeight: 800 }}>
                {gameState.lastPlanRevealEvent.hasPrePlanTrigger
                  ? `🪦 Pre-Plan resolved — ${gameState.lastPlanRevealEvent.revealedCard.name} moved to ${gameState.lastPlanRevealEvent.defenderName}'s Retirement Area!`
                  : `🃏 Card placed into ${gameState.lastPlanRevealEvent.defenderName}'s Hand!`}
              </div>

              <div className="ack-status-row">
                <span style={{ fontSize: '12px', color: '#d8b4fe' }}>
                  Confirmed: {gameState.lastPlanRevealEvent.acknowledgedBy.length} / 2 Players
                </span>

                {!isSpectator &&
                  (gameState.lastPlanRevealEvent.acknowledgedBy.includes(mySeat) ? (
                    <span style={{ fontSize: '13px', color: '#fde047', fontWeight: 800 }}>
                      ✅ Waiting for {opp.displayName}...
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="action-bar-btn primary"
                      style={{ fontSize: '13.5px', padding: '9px 20px' }}
                      onClick={() => sendAction('ACK_PLAN_REVEAL')}
                    >
                      ✅ Acknowledge &amp; Continue
                    </button>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {gameState.lastStoryRevealEvent && (
        <div className="inspector-backdrop">
          <div className="plan-reveal-modal has-trap">
            <div className="trap-exclamation-burst">
              📖 STORY STAGE {gameState.lastStoryRevealEvent.stage} COMPLETED!
            </div>

            <img
              src={gameState.lastStoryRevealEvent.storyCard.imageUrl}
              alt={gameState.lastStoryRevealEvent.storyCard.name}
              className="plan-reveal-card-flip story-landscape"
            />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
              <div
                style={{
                  background: '#ec4899',
                  color: '#fff',
                  fontSize: '12px',
                  fontWeight: 900,
                  padding: '3px 12px',
                  borderRadius: '10px',
                  alignSelf: 'flex-start',
                }}
              >
                ✨ {gameState.lastStoryRevealEvent.attackerName} PROGRESSED STORY (
                {gameState.lastStoryRevealEvent.stage}/4)
              </div>

              <h3 style={{ margin: 0, color: '#fbcfe8', fontSize: '21px' }}>
                {gameState.lastStoryRevealEvent.storyCard.name}
              </h3>

              <p style={{ fontSize: '15px', lineHeight: 1.5, color: '#f3e8ff', margin: 0 }}>
                {cleanCardText(gameState.lastStoryRevealEvent.storyCard.effectText) ||
                  'No printed promotion effect.'}
              </p>

              {gameState.lastStoryRevealEvent.triggeredEffectSummary && (
                <div
                  style={{
                    background: 'rgba(52, 211, 153, 0.16)',
                    border: '1.5px solid #34d399',
                    borderRadius: '10px',
                    padding: '8px 12px',
                    fontSize: '13.5px',
                    color: '#34d399',
                    fontWeight: 800,
                  }}
                >
                  ✨ {gameState.lastStoryRevealEvent.triggeredEffectSummary}
                </div>
              )}

              <div className="ack-status-row">
                <span style={{ fontSize: '12px', color: '#d8b4fe' }}>
                  Confirmed: {gameState.lastStoryRevealEvent.acknowledgedBy.length} / 2 Players
                </span>

                {!isSpectator &&
                  (gameState.lastStoryRevealEvent.acknowledgedBy.includes(mySeat) ? (
                    <span style={{ fontSize: '13px', color: '#fde047', fontWeight: 800 }}>
                      ✅ Waiting for {opp.displayName}...
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="action-bar-btn primary"
                      style={{ fontSize: '13.5px', padding: '9px 20px' }}
                      onClick={() => sendAction('ACK_STORY_REVEAL')}
                    >
                      ✅ Acknowledge &amp; Continue
                    </button>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {gameState.phase === 'GAME_OVER' && winnerPlayer && (() => {
        const series = gameState.seriesState;
        const isBo3Intermission =
          Boolean(series) &&
          Number(series!.wins?.['0'] || 0) < 2 &&
          Number(series!.wins?.['1'] || 0) < 2;

        if (isBo3Intermission && series) {
          const myWins = Number(series.wins?.[mySeat] || 0);
          const oppWins = Number(series.wins?.[oppSeat] || 0);
          const myBox = series.deckboxSummaries?.[mySeat] || [];
          const selectedIdx = Number(series.selectedDeckIndex?.[mySeat] || 0);
          const amIReady = Boolean(series.nextGameReady?.[mySeat]);
          const isOppReady = Boolean(series.nextGameReady?.[oppSeat]);

          return (
            <div className="victory-fanfare-overlay">
              <h1 className="victory-trophy-banner" style={{ fontSize: '34px' }}>
                🏆 Game {series.gameNumber} Winner: {winnerPlayer.displayName}!
              </h1>
              <p
                style={{
                  fontSize: '16px',
                  color: '#fde047',
                  fontWeight: 900,
                  margin: '0 0 12px',
                  zIndex: 10,
                }}
              >
                Best-of-3 Series Score: {me.displayName} {myWins} – {oppWins} {opp.displayName}
              </p>

              {!isSpectator && (
                <div
                  className="match-reward-card"
                  style={{ maxWidth: '560px', width: '92vw', zIndex: 10 }}
                >
                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: 900,
                      color: '#fde047',
                      marginBottom: '8px',
                    }}
                  >
                    📦 Deckbox Swap — Select Deck for Game {series.gameNumber + 1} (Blind Pick)
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      gap: '10px',
                      justifyContent: 'center',
                      flexWrap: 'wrap',
                      marginBottom: '12px',
                    }}
                  >
                    {myBox.map((entry, idx) => {
                      const isPicked = idx === selectedIdx;
                      return (
                        <button
                          key={`${entry.deckId}-${idx}`}
                          type="button"
                          disabled={amIReady}
                          className={`action-bar-btn ${isPicked ? 'gold' : 'secondary'}`}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '10px 14px',
                            border: isPicked
                              ? '2.5px solid #fde047'
                              : '1.5px solid rgba(255,255,255,0.3)',
                          }}
                          onClick={() => {
                            const liveWs =
                              activeWsRef.current?.readyState === WebSocket.OPEN
                                ? activeWsRef.current
                                : ws;
                            if (liveWs.readyState === WebSocket.OPEN) {
                              liveWs.send(
                                JSON.stringify({ type: 'SELECT_SERIES_DECK', deckIndex: idx })
                              );
                            }
                          }}
                        >
                          {entry.leader?.imageUrl && (
                            <img
                              src={entry.leader.imageUrl}
                              alt={entry.deckName}
                              style={{
                                width: '54px',
                                height: '75px',
                                borderRadius: '6px',
                                objectFit: 'fill',
                              }}
                            />
                          )}
                          <span style={{ fontSize: '12px' }}>
                            {isPicked ? '✅ ' : ''}Deck #{idx + 1}: {entry.deckName}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ fontSize: '12.5px', color: '#fbcfe8', marginBottom: '10px' }}>
                    {isOppReady
                      ? `✅ ${opp.displayName} has locked in their deck!`
                      : `⏳ ${opp.displayName} is still inspecting their Deckbox...`}
                  </div>

                  <button
                    type="button"
                    className="action-bar-btn primary"
                    disabled={amIReady}
                    style={{ fontSize: '15px', padding: '11px 28px' }}
                    onClick={() => {
                      const liveWs =
                        activeWsRef.current?.readyState === WebSocket.OPEN
                          ? activeWsRef.current
                          : ws;
                      if (liveWs.readyState === WebSocket.OPEN) {
                        liveWs.send(JSON.stringify({ type: 'READY_NEXT_GAME' }));
                      }
                    }}
                  >
                    {amIReady
                      ? `✓ Locked In — Waiting for ${opp.displayName}...`
                      : `⚔️ Lock In & Start Game ${series.gameNumber + 1}`}
                  </button>
                </div>
              )}

              <button
                type="button"
                className="action-bar-btn secondary"
                style={{ fontSize: '13px', padding: '9px 20px', zIndex: 10 }}
                onClick={onLeaveMatch}
              >
                🚪 Concede Series &amp; Leave
              </button>
            </div>
          );
        }

        return (
          <div className="victory-fanfare-overlay">
            <div className="confetti-container">
              {Array.from({ length: 45 }).map((_, i) => (
                <div
                  key={i}
                  className="confetti-piece"
                  style={{
                    left: `${(i * 2.25) % 100}%`,
                    backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                    animationDuration: `${2.4 + (i % 5) * 0.45}s`,
                    animationDelay: `${(i % 7) * 0.25}s`,
                  }}
                />
              ))}
            </div>

            <h1 className="victory-trophy-banner">
              🎉🏆 {winnerPlayer.displayName} WINS
              {series ? ` THE SERIES (${series.wins['0']}–${series.wins['1']})` : ''}! 🏆🎉
            </h1>
            <p style={{ fontSize: '16px', color: '#fbcfe8', margin: '0 0 14px', zIndex: 10 }}>
              {gameState.winReason || 'Completed all 4 Story Stages in Equestria Clash!'}
            </p>

            <div className="victory-winner-card">
              {winnerMane?.imageUrl && (
                <img src={winnerMane.imageUrl} alt={winnerMane.name} />
              )}
              <strong style={{ fontSize: '18px', color: '#fde047' }}>
                {winnerMane?.name || winnerPlayer.displayName}
              </strong>
            </div>

            {myReward && (
              <div className="match-reward-card">
                <div
                  style={{
                    fontSize: '14px',
                    fontWeight: 900,
                    color: '#fde047',
                    marginBottom: '6px',
                    textTransform: 'uppercase',
                  }}
                >
                  🪙 Match Rewards ({myReward.queueTier.replace('_', ' ')})
                </div>
                {myReward.totalEarned > 0 ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                      fontSize: '13.5px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Match Payout:</span>
                      <strong>+{myReward.basePoints} PP</strong>
                    </div>
                    {myReward.firstWinBonus > 0 && (
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          color: '#34d399',
                        }}
                      >
                        <span>✨ First Win of the Day:</span>
                        <strong>+{myReward.firstWinBonus} PP</strong>
                      </div>
                    )}
                    {myReward.streakBonus > 0 && (
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          color: '#38bdf8',
                        }}
                      >
                        <span>🔥 Win Streak Bonus:</span>
                        <strong>+{myReward.streakBonus} PP</strong>
                      </div>
                    )}
                    <div
                      style={{
                        borderTop: '1px solid rgba(255,255,255,0.2)',
                        paddingTop: '6px',
                        marginTop: '4px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        color: '#fde047',
                        fontSize: '15px',
                      }}
                    >
                      <span>Total Earned:</span>
                      <strong>
                        +{myReward.totalEarned} 🪙 (Balance: {myReward.newBalance})
                      </strong>
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: '12.5px', color: '#fbcfe8' }}>{myReward.note}</div>
                )}
              </div>
            )}

            <button
              type="button"
              className="action-bar-btn gold"
              style={{ fontSize: '16px', padding: '14px 36px', zIndex: 10 }}
              onClick={onLeaveMatch}
            >
              ✨ Return to Main Hub
            </button>
          </div>
        );
      })()}

      {powerBreakdown && (
        <div className="inspector-backdrop" onClick={() => setPowerBreakdown(null)}>
          <div
            className="inspector-card-box"
            style={{ flexDirection: 'column', maxWidth: '460px', gap: '12px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: 0, color: '#fde047', fontSize: '20px' }}>
              ⚡ Total Inspiration Breakdown ({powerBreakdown.laneName} Lane)
            </h3>
            <div style={{ fontSize: '15px', fontWeight: 800, color: '#fbcfe8' }}>
              {powerBreakdown.cardName}
            </div>
            <div
              style={{
                background: 'rgba(255, 255, 255, 0.08)',
                borderRadius: '12px',
                padding: '12px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                fontSize: '14px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Base Character Inspiration:</span>
                <strong>{powerBreakdown.baseInspiration}</strong>
              </div>
              {powerBreakdown.lines.map((line, idx) => (
                <div
                  key={idx}
                  style={{ display: 'flex', justifyContent: 'space-between', color: line.color }}
                >
                  <span>{line.label}:</span>
                  <strong>{line.bonus >= 0 ? `+${line.bonus}` : line.bonus}</strong>
                </div>
              ))}
              <div
                style={{
                  borderTop: '1px solid rgba(255,255,255,0.2)',
                  paddingTop: '8px',
                  marginTop: '4px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  color: '#fde047',
                  fontSize: '16px',
                }}
              >
                <span>Total Current Inspiration:</span>
                <strong>⚡ {powerBreakdown.totalInspiration}</strong>
              </div>
            </div>
            <button
              type="button"
              className="action-bar-btn secondary"
              onClick={() => setPowerBreakdown(null)}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {viewedRetirement && (
        <div className="inspector-backdrop" onClick={() => setViewedRetirement(null)}>
          <div className="retirement-viewer-modal" onClick={(e) => e.stopPropagation()}>
            <div className="retirement-viewer-header">
              <div>
                <h3 style={{ margin: 0, color: '#fde047', fontSize: '20px' }}>
                  🪦 {viewedRetirement.ownerName}&apos;s Retirement Area (
                  {viewedRetirement.cards.length})
                </h3>
                <span style={{ fontSize: '13px', color: '#e9d5ff' }}>
                  Ordered newest (top of pile) to oldest • Click any card to inspect rules text
                </span>
              </div>
              <button
                type="button"
                className="action-bar-btn secondary"
                onClick={() => setViewedRetirement(null)}
              >
                ✕ Close
              </button>
            </div>

            {viewedRetirement.cards.length === 0 ? (
              <div style={{ padding: '36px', textAlign: 'center', color: '#d8b4fe', fontSize: '15px' }}>
                No cards in this Retirement Area yet.
              </div>
            ) : (
              <div className="retirement-cards-scroll-grid">
                {viewedRetirement.cards.map((card, idx) => (
                  <div
                    key={`${card.id}-${idx}`}
                    className={`retirement-card-entry ${
                      isStoryCard(card) ? 'story-entry' : ''
                    } ${getCardFoilClass(card)}`}
                    onClick={() => setInspectedCard(card)}
                  >
                    <span className="retirement-order-tag">
                      #{viewedRetirement.cards.length - idx}
                    </span>
                    <img src={card.imageUrl || CARD_BACK_URL} alt={card.name} />
                    <div className="retirement-card-name">{card.name}</div>
                    <div className="retirement-card-sub">{card.type}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <CardPreviewModal card={inspectedCard} onClose={() => setInspectedCard(null)} />

      {showInMatchBugModal && (
        <div
          className="inspector-backdrop"
          onClick={() => !submittingMatchBug && setShowInMatchBugModal(false)}
        >
          <form
            className="inspector-card-box"
            style={{ flexDirection: 'column', maxWidth: '500px', gap: '12px' }}
            onSubmit={handleSubmitMatchBug}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: 0, color: '#fde047', fontSize: '20px' }}>
              🐞 Report In-Match Gameplay Bug
            </h3>
            <p style={{ margin: 0, fontSize: '13px', color: '#fbcfe8' }}>
              This automatically attaches a complete snapshot of Turn{' '}
              <strong>{gameState.turnNumber}</strong> ({gameState.phase}), all lanes, hands, and all{' '}
              <strong>{debugTraces.length}</strong> Debug Trace entries!
            </p>
            <textarea
              rows={4}
              required
              placeholder="Which card or rule didn't trigger as expected?"
              value={inMatchBugSummary}
              onChange={(e) => setInMatchBugSummary(e.target.value)}
              style={{
                width: '100%',
                padding: '10px',
                borderRadius: '10px',
                background: '#12071c',
                color: '#fff',
                border: '2px solid #f472b6',
                fontFamily: 'Nunito, sans-serif',
                boxSizing: 'border-box',
              }}
            />
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="action-bar-btn secondary"
                onClick={() => setShowInMatchBugModal(false)}
                disabled={submittingMatchBug}
              >
                Cancel
              </button>
              <button type="submit" className="action-bar-btn gold" disabled={submittingMatchBug}>
                {submittingMatchBug ? 'Capturing Snapshot...' : 'Submit Snapshot 🐞'}
              </button>
            </div>
          </form>
        </div>
      )}

      {isOneHandMobile ? (
        <div className="mobile-arena-shell">
          <button
            type="button"
            className="retire-edge-tab left-tab"
            onClick={() => toggleRetireSide('LEFT_OPP')}
          >
            🪦 Rival ({opp.retirement.length})
          </button>

          <button
            type="button"
            className="retire-edge-tab right-tab"
            onClick={() => toggleRetireSide('RIGHT_SELF')}
          >
            🪦 You ({me.retirement.length})
          </button>

          {renderRetirementSideDrawer(
            opp,
            'left-drawer',
            `👑 Rival Retirement • ${opp.displayName}`,
            openRetireSide === 'LEFT_OPP'
          )}

          {renderRetirementSideDrawer(
            me,
            'right-drawer',
            `✨ Your Retirement • ${me.displayName}`,
            openRetireSide === 'RIGHT_SELF'
          )}

          <div className="mobile-mane-header opp">
            <div className="mobile-mane-identity">
              <img
                src={oppMane?.imageUrl || CARD_BACK_URL}
                alt={oppMane?.name || 'Opponent Mane Character'}
                className="mobile-mane-card-thumb"
                onClick={() => oppMane && setInspectedCard(oppMane)}
              />
              <div className="mobile-mane-text-col">
                <div className="mobile-mane-name-row">
                  <strong>👑 {opp.displayName}</strong>
                  <span className="mobile-mini-stat">📖 Story {opp.storyProgress}/4</span>
                  <span className="mobile-mini-stat">
                    🌈 Harmony {oppOpenScenes}/{oppTotalScenes}
                  </span>
                  <span className="mobile-mini-stat">🪦 {opp.retirement.length}</span>
                </div>
                <div className={`mane-inline-bubble mobile-bubble tone-${opp.speechBubble?.tone || 'INFO'}`}>
                  💬 {opp.speechBubble?.text || 'Watching...'}
                </div>
              </div>
            </div>

            <div className="mobile-top-utilities">
              <button
                type="button"
                className="mobile-icon-btn"
                title="Report In-Match Bug"
                onClick={() => setShowInMatchBugModal(true)}
              >
                🐞
              </button>
              <button
                type="button"
                className="mobile-icon-btn"
                title="Switch to Desktop Layout"
                onClick={() => setIsOneHandMobile(false)}
              >
                🖥️
              </button>
              <button
                type="button"
                className="mobile-icon-btn"
                title="Match Menu"
                onClick={() => {
                  setOpenMobileDrawer('NONE');
                  setOpenRetireSide('NONE');
                  setMobileMenuOpen((prev) => !prev);
                }}
              >
                ⚙️
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div className="mobile-settings-popover">
              <button
                type="button"
                className="action-bar-btn secondary"
                onClick={() => {
                  setIsMobileLogOpen((prev) => !prev);
                  setMobileMenuOpen(false);
                }}
              >
                📜 Log ({actionLogs.length}) / 🐞 ({debugTraces.length})
              </button>
              <button
                type="button"
                className="action-bar-btn secondary"
                onClick={() => setIsMuted(soundFX.toggleMute())}
              >
                {isMuted ? '🔇 Unmute' : '🔊 Mute'}
              </button>
              <button
                type="button"
                className="action-bar-btn secondary"
                style={{ borderColor: '#fb7185', color: '#fda4af' }}
                onClick={() => {
                  const liveWs =
                    activeWsRef.current?.readyState === WebSocket.OPEN
                      ? activeWsRef.current
                      : ws;
                  if (liveWs.readyState === WebSocket.OPEN) {
                    liveWs.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
                  }
                  onLeaveMatch();
                }}
              >
                🚪 Leave / Forfeit
              </button>
            </div>
          )}

          <button
            type="button"
            className="mobile-tray-grip-top"
            onPointerDown={(e) => handleTrayPointerDown(e, 'TOP_OPP')}
            onPointerMove={handleTrayPointerMove}
            onPointerUp={handleTrayPointerUp}
            onTouchStart={(e) => handleTrayTouchStart(e, 'TOP_OPP')}
            onTouchMove={handleTrayTouchMove}
            onTouchEnd={handleTrayPointerUp}
            onClick={() => toggleMobileTray('TOP_OPP')}
          >
            {openMobileDrawer === 'TOP_OPP' ? '⌃' : '⌄'} Rival Story &amp; Harmony ({oppOpenScenes}/
            {oppTotalScenes} • 📖 {opp.storyProgress}/4)
          </button>

          <div
            className={`mobile-slide-tray top-slide-tray ${
              openMobileDrawer === 'TOP_OPP' ? 'open' : ''
            }`}
          >
            {renderMobileTrayContents(opp, true)}
            <div
              className="mobile-tray-handle-bar"
              onPointerDown={(e) => handleTrayPointerDown(e, 'TOP_OPP')}
              onPointerMove={handleTrayPointerMove}
              onPointerUp={handleTrayPointerUp}
              onTouchStart={(e) => handleTrayTouchStart(e, 'TOP_OPP')}
              onTouchMove={handleTrayTouchMove}
              onTouchEnd={handleTrayPointerUp}
            >
              <div className="mobile-tray-drag-pill">⌄ Slide Up to Close</div>
            </div>
          </div>

          {renderLaneStrip(opp, true)}

          <div className={`center-timeline-strip mobile-timeline ${isMyTurn ? 'my-turn' : 'opp-turn'}`}>
            <div className="timeline-left-info">
              <div className="timeline-turn-row">
                <span className="turn-badge">T{gameState.turnNumber}</span>
                <span className="timeline-turn-owner">
                  {isMyTurn
                    ? '🔵 YOUR TURN'
                    : `🔴 ${activeTurnOwnerName.toUpperCase()}'S TURN`}
                </span>
                <span style={{ fontSize: '11px', color: secondsLeft <= 30 ? '#fca5a5' : '#fde047' }}>
                  ⏱️ {formatTimer(secondsLeft)}
                </span>
              </div>

              <div className="center-harmony-hud-row">
                <span className="center-hud-pill self">
                  🌈 Harmony: <strong>{myOpenScenes}/{myTotalScenes}</strong>
                </span>
                <span className="center-hud-pill opp">
                  👑 Rival: <strong>{oppOpenScenes}/{oppTotalScenes}</strong>
                </span>
                <span className="center-hud-pill story">
                  📖 Story {me.storyProgress}/4 vs {opp.storyProgress}/4
                </span>
              </div>

              <div className="phase-stepper-bar compact">
                <span className={`phase-step-pill ${activeStepIndex === 0 ? 'active' : ''}`}>1. Start</span>
                <span className={`phase-step-pill ${activeStepIndex === 1 ? 'active' : ''}`}>2. Main</span>
                <span className={`phase-step-pill ${activeStepIndex === 2 ? 'active' : ''}`}>3. Contact</span>
                <span className={`phase-step-pill ${activeStepIndex === 3 ? 'active' : ''}`}>4. End</span>
              </div>
            </div>

            {renderPrimaryActionControl(true)}
          </div>

          {renderLaneStrip(me, false)}

          <div
            className={`mobile-slide-tray bottom-slide-tray ${
              openMobileDrawer === 'BOTTOM_SELF' ? 'open' : ''
            }`}
          >
            <div
              className="mobile-tray-handle-bar"
              onPointerDown={(e) => handleTrayPointerDown(e, 'BOTTOM_SELF')}
              onPointerMove={handleTrayPointerMove}
              onPointerUp={handleTrayPointerUp}
              onTouchStart={(e) => handleTrayTouchStart(e, 'BOTTOM_SELF')}
              onTouchMove={handleTrayTouchMove}
              onTouchEnd={handleTrayPointerUp}
            >
              <div className="mobile-tray-drag-pill">⌄ Slide Down to Hide Your Tray</div>
            </div>
            {renderMobileTrayContents(me, false)}
          </div>

          <button
            type="button"
            className="mobile-tray-grip-bottom"
            onPointerDown={(e) => handleTrayPointerDown(e, 'BOTTOM_SELF')}
            onPointerMove={handleTrayPointerMove}
            onPointerUp={handleTrayPointerUp}
            onTouchStart={(e) => handleTrayTouchStart(e, 'BOTTOM_SELF')}
            onTouchMove={handleTrayTouchMove}
            onTouchEnd={handleTrayPointerUp}
            onClick={() => toggleMobileTray('BOTTOM_SELF')}
          >
            {openMobileDrawer === 'BOTTOM_SELF' ? '⌄' : '⌃'} Your Story &amp; Harmony ({myOpenScenes}/
            {myTotalScenes} • 📖 {me.storyProgress}/4)
          </button>

          <div className="mobile-mane-header self">
            <div className="mobile-mane-identity">
              <img
                src={myMane?.imageUrl || CARD_BACK_URL}
                alt={myMane?.name || 'Your Mane Character'}
                className="mobile-mane-card-thumb"
                onClick={() => myMane && setInspectedCard(myMane)}
              />
              <div className="mobile-mane-text-col">
                <div className="mobile-mane-name-row">
                  <strong>✨ {me.displayName}</strong>
                  <span className="mobile-mini-stat">📖 Story {me.storyProgress}/4</span>
                  <span className="mobile-mini-stat">
                    🌈 Harmony {myOpenScenes}/{myTotalScenes}
                  </span>
                  <span className="mobile-mini-stat">🪦 {me.retirement.length}</span>
                  {canActivateMyMane && (
                    <button
                      type="button"
                      className="action-bar-btn gold"
                      style={{ padding: '2px 7px', fontSize: '10px' }}
                      onClick={() => sendAction('ACTIVATE_MANE_ABILITY')}
                    >
                      ✨ Mane
                    </button>
                  )}
                </div>
                <div
                  className={`mane-inline-bubble mobile-bubble tone-${
                    localHintText ? 'WARNING' : me.speechBubble?.tone || 'INFO'
                  }`}
                >
                  💬 {localHintText || me.speechBubble?.text || 'Ready!'}
                </div>
              </div>
            </div>
          </div>

          {!isSpectator && (
            <div className="mobile-fanned-hand-dock">
              {me.hand.map((card, idx) => {
                const isSelected = selectedHandCardId === card.id;
                const canAfford = canAffordCardWithHarmony(me, card, opp);
                const total = me.hand.length;
                const mid = (total - 1) / 2;
                const offset = idx - mid;
                const rot = total > 1 ? offset * 3.5 : 0;
                const lift = total > 1 ? Math.abs(offset) * 2.5 : 0;

                return (
                  <div
                    key={`${card.id}-${idx}`}
                    draggable={isMyTurn && gameState.phase === 'MAIN_PHASE' && canAfford}
                    onDragStart={(e) => {
                      e.dataTransfer?.setData('text/plain', card.id);
                      setDraggedHandCardId(card.id);
                      setSelectedHandCardId(card.id);
                    }}
                    onDragEnd={() => {
                      setDraggedHandCardId(null);
                      setDragOverField(false);
                    }}
                    className={`mobile-fan-card ${isSelected ? 'selected' : ''} ${
                      !canAfford ? 'unaffordable' : getCardFoilClass(card)
                    }`}
                    style={{
                      transform: isSelected
                        ? 'translateY(-18px) scale(1.12) rotate(0deg)'
                        : `translateY(${lift}px) rotate(${rot}deg)`,
                      zIndex: isSelected ? 40 : 10 + idx,
                    }}
                    onClick={() => handleHandCardClick(card)}
                    onContextMenu={(e) => handleContextMenu(e, card)}
                    onTouchStart={() => handleTouchStartInspect(card)}
                    onTouchEnd={handleTouchEndInspect}
                  >
                    <img src={card.imageUrl} alt={card.name} />
                    {isSelected && (
                      <button
                        type="button"
                        className="mobile-inspect-badge"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInspectedCard(card);
                        }}
                      >
                        🔍
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="desktop-three-col-tabletop">
          <div className="col1-faceoff-sidebar">
            <div className={`sidebar-mane-box opp ${gameState.turnPlayerId === oppSeat ? 'active' : ''}`}>
              <img
                src={oppMane?.imageUrl || CARD_BACK_URL}
                alt={oppMane?.name || 'Opponent Mane Character'}
                className="sidebar-mane-card"
                onMouseEnter={() => oppMane && setHoveredActingCard(oppMane)}
                onContextMenu={(e) => handleContextMenu(e, oppMane)}
              />
              <div className="sidebar-mane-meta">
                <div className="sidebar-mane-title">👑 {opp.displayName}</div>
                <div className={`mane-speech-callout opp tone-${opp.speechBubble?.tone || 'INFO'}`}>
                  {opp.speechBubble?.text || 'Watching the board...'}
                </div>
              </div>
            </div>

            <div className="sidebar-center-inspector-log">
              <div className="sidebar-acting-card-pane">
                {currentActingCard?.imageUrl ? (
                  <img
                    src={currentActingCard.imageUrl}
                    alt={currentActingCard.name}
                    className="acting-card-preview-img"
                    onClick={() => setInspectedCard(currentActingCard)}
                  />
                ) : (
                  <img src={CARD_BACK_URL} alt="Card Back" className="acting-card-preview-img" />
                )}
                <div className="acting-card-text-col">
                  <div className="sidebar-pane-label">✨ Acting Card</div>
                  <div className="acting-card-caption" title={currentActingCaption}>
                    {currentActingCaption}
                  </div>
                </div>
              </div>

              <div className="sidebar-live-log-pane">
                <div className="sidebar-log-tabs">
                  <button
                    type="button"
                    className={`sidebar-log-tab ${logTab === 'LOG' ? 'active' : ''}`}
                    onClick={() => setLogTab('LOG')}
                  >
                    📜 Log ({actionLogs.length})
                  </button>
                  <button
                    type="button"
                    className={`sidebar-log-tab ${logTab === 'DEBUG' ? 'active' : ''}`}
                    onClick={() => setLogTab('DEBUG')}
                  >
                    🐞 ({debugTraces.length})
                  </button>
                </div>

                <div className="sidebar-log-scroll">
                  {logTab === 'LOG'
                    ? actionLogs.map((entry) => (
                        <div key={entry.id} className={`sidebar-log-entry cat-${entry.category}`}>
                          <strong>[T{entry.turn}] {entry.actor}:</strong> {entry.text}
                        </div>
                      ))
                    : debugTraces.map((dbg: any) => (
                        <div key={dbg.id} className="sidebar-log-entry cat-EFFECT">
                          <strong>[T{dbg.turn}] {dbg.cardName}:</strong> {dbg.status} — {dbg.notes}
                        </div>
                      ))}
                  <div ref={logEndRef} />
                </div>
              </div>
            </div>

            <div className={`sidebar-mane-box self ${gameState.turnPlayerId === mySeat ? 'active' : ''}`}>
              <img
                src={myMane?.imageUrl || CARD_BACK_URL}
                alt={myMane?.name || 'Your Mane Character'}
                className="sidebar-mane-card"
                onMouseEnter={() => myMane && setHoveredActingCard(myMane)}
                onContextMenu={(e) => handleContextMenu(e, myMane)}
              />
              <div className="sidebar-mane-meta">
                <div className="sidebar-mane-title">
                  <span>✨ {me.displayName}</span>
                  {canActivateMyMane && (
                    <button
                      type="button"
                      className="action-bar-btn gold"
                      style={{ padding: '2px 7px', fontSize: '10px' }}
                      onClick={() => sendAction('ACTIVATE_MANE_ABILITY')}
                    >
                      ✨ Activate
                    </button>
                  )}
                </div>
                <div
                  className={`mane-speech-callout self tone-${
                    localHintText ? 'WARNING' : me.speechBubble?.tone || 'INFO'
                  }`}
                >
                  {localHintText || me.speechBubble?.text || 'Ready for our next move!'}
                </div>
              </div>
            </div>
          </div>

          <div className="col23-playfield-wrapper">
            {renderDesktopPlaymatHalf(opp, true)}

            <div className={`center-timeline-strip ${isMyTurn ? 'my-turn' : 'opp-turn'}`}>
              <div className="timeline-left-info">
                <span className="turn-badge">TURN {gameState.turnNumber}</span>
                <span className="timeline-turn-owner">
                  {isMyTurn
                    ? `🔵 YOUR TURN (${me.displayName.toUpperCase()})`
                    : `🔴 ${activeTurnOwnerName.toUpperCase()}'S TURN`}
                </span>

                <div className="center-harmony-hud-row">
                  <span
                    className="center-hud-pill self"
                    title="Your untapped Force of Harmony scenes out of total scenes in your Scene Area"
                  >
                    🌈 Your Harmony: <strong>{myOpenScenes}/{myTotalScenes}</strong> Untapped
                  </span>
                  <span
                    className="center-hud-pill opp"
                    title="Opponent's untapped Force of Harmony scenes out of total scenes in their Scene Area"
                  >
                    👑 Rival Harmony: <strong>{oppOpenScenes}/{oppTotalScenes}</strong> Untapped
                  </span>
                  <span
                    className="center-hud-pill story"
                    title="Story Stage Progress (First to 4/4 wins)"
                  >
                    📖 Story: <strong>{me.storyProgress}/4</strong> vs <strong>{opp.storyProgress}/4</strong>
                  </span>
                </div>

                <div className="phase-stepper-bar" title="Rules v1.3.0 Turn Phases">
                  <span className={`phase-step-pill ${activeStepIndex === 0 ? 'active' : ''}`}>
                    1. Start
                  </span>
                  <span className={`phase-step-pill ${activeStepIndex === 1 ? 'active' : ''}`}>
                    2. Main
                  </span>
                  <span className={`phase-step-pill ${activeStepIndex === 2 ? 'active' : ''}`}>
                    3. Contact
                  </span>
                  <span className={`phase-step-pill ${activeStepIndex === 3 ? 'active' : ''}`}>
                    4. End
                  </span>
                </div>
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 900,
                    color: secondsLeft <= 30 ? '#fca5a5' : '#fde047',
                  }}
                >
                  ⏱️ {formatTimer(secondsLeft)}
                </span>
              </div>

              <div className="timeline-right-actions">
                {renderPrimaryActionControl(false)}

                <div className="timeline-utility-icons">
                  <button
                    type="button"
                    className="utility-mini-btn"
                    title="Switch to Mobile One-Hand View"
                    onClick={() => setIsOneHandMobile(true)}
                  >
                    📱
                  </button>
                  <button
                    type="button"
                    className="utility-mini-btn"
                    title="Report In-Match Bug"
                    onClick={() => setShowInMatchBugModal(true)}
                  >
                    🐞
                  </button>
                  <button
                    type="button"
                    className="utility-mini-btn"
                    title={isMuted ? 'Unmute Sound' : 'Mute Sound'}
                    onClick={() => setIsMuted(soundFX.toggleMute())}
                  >
                    {isMuted ? '🔇' : '🔊'}
                  </button>
                  <button
                    type="button"
                    className="utility-mini-btn leave"
                    title="Leave / Forfeit Match"
                    onClick={() => {
                      const liveWs =
                        activeWsRef.current?.readyState === WebSocket.OPEN
                          ? activeWsRef.current
                          : ws;
                      if (liveWs.readyState === WebSocket.OPEN) {
                        liveWs.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
                      }
                      onLeaveMatch();
                    }}
                  >
                    🚪
                  </button>
                </div>
              </div>
            </div>

            {renderDesktopPlaymatHalf(me, false)}

            {delayedTriggers.length > 0 && (
              <div className="delayed-triggers-strip">
                <strong style={{ color: '#fde047' }}>
                  ⏳ End Triggers ({delayedTriggers.length}):
                </strong>
                {delayedTriggers.map((trig) => (
                  <span
                    key={trig.id}
                    className="delayed-trigger-chip"
                    onClick={() => setInspectedCard(trig.sourceCard)}
                  >
                    {trig.sourceCard.name}
                  </span>
                ))}
              </div>
            )}

            {!isSpectator && (
              <div className="desktop-hand-dock-section">
                {isMyTurn && gameState.phase === 'MAIN_PHASE' && selectedHandCard && (
                  <div className="quick-deploy-lane-bar">
                    <span>
                      Play <strong>{selectedHandCard.name}</strong>:
                    </span>
                    {(['left', 'center', 'right'] as const).map((laneKey) => {
                      const slot = me.adventureArea[laneKey];
                      const isChar = isDeployableCharacterCard(selectedHandCard);
                      const isItem =
                        String(selectedHandCard.type || '').trim().toLowerCase() === 'item';
                      const valid =
                        (isChar && slot.character === null) ||
                        (isItem && canItemAdornCharacter(selectedHandCard, slot.character));
                      if (!valid) return null;
                      return (
                        <button
                          key={laneKey}
                          type="button"
                          className="quick-lane-btn"
                          onClick={() => deploySelectedCardToLane(laneKey)}
                        >
                          {laneKey.toUpperCase()}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className="quick-lane-btn cancel"
                      onClick={() => setSelectedHandCardId(null)}
                    >
                      ✕
                    </button>
                  </div>
                )}

                <div className="player-hand-dock">
                  {me.hand.map((card, idx) => {
                    const isSelected = selectedHandCardId === card.id;
                    const canAfford = canAffordCardWithHarmony(me, card, opp);
                    return (
                      <div
                        key={`${card.id}-${idx}`}
                        draggable={isMyTurn && gameState.phase === 'MAIN_PHASE' && canAfford}
                        onDragStart={(e) => {
                          e.dataTransfer?.setData('text/plain', card.id);
                          setDraggedHandCardId(card.id);
                          setSelectedHandCardId(card.id);
                        }}
                        onDragEnd={() => {
                          setDraggedHandCardId(null);
                          setDragOverField(false);
                        }}
                        className={`hand-card-item ${isSelected ? 'selected' : ''} ${
                          !canAfford ? 'unaffordable' : getCardFoilClass(card)
                        }`}
                        onMouseEnter={() => setHoveredActingCard(card)}
                        onClick={() => handleHandCardClick(card)}
                        onContextMenu={(e) => handleContextMenu(e, card)}
                        onTouchStart={() => handleTouchStartInspect(card)}
                        onTouchEnd={handleTouchEndInspect}
                      >
                        <img src={card.imageUrl} alt={card.name} />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}