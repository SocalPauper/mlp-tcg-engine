export type MiniGameId =
  | 'memory_match'
  | 'silhouette_guess'
  | 'card_quiz'
  | 'cloudsdale_dash'
  | 'sweet_apple_catch'
  | 'spike_bubble_pop';

export interface MiniGameCard {
  id: string;
  name: string;
  card_type?: string;
  element?: string;
  rarity?: string;
  set_code?: string;
  cost?: number;
  power?: number;
  image_url?: string;
  imageUrl?: string;
}

export interface MiniGameResult {
  gameId: MiniGameId;
  score: number;
  meta?: Record<string, any>;
}

export interface MiniGameProps {
  cards: MiniGameCard[];
  onComplete: (result: MiniGameResult) => void;
  onBack: () => void;
}
