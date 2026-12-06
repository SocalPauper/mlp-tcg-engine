# Equestria Clash (`mlp-tcg-engine`) File Index & Architecture

## `1_frontend/src/` — React + TypeScript + Vite Client
- Entry & config: `App.tsx`, `main.tsx`, `config.ts`, `index.css`
- Context & utils: `context/AuthContext.tsx`, `utils/cardTaxonomy.ts`, `utils/cardFoil.ts`, `utils/soundEffects.ts`, `utils/tabCache.ts`, `styles/cardFoil.ts`, `styles/CardFoil.css`
- Core UI & views:
  - Deck building & collection: `components/DeckBuilder.tsx` (`DeckBuilder.css`), `components/StableHub.tsx`, `components/CollectionBinder.tsx`, `components/CommunityDecksHub.tsx`
  - Gameplay & lobby: `components/GameBoard.tsx` (`GameBoard.css`), `components/MatchLobbyView.tsx`, `components/RulesGlossaryTab.tsx`
  - Shop, social & admin: `components/ShopView.tsx`, `components/MainHub.tsx`, `components/FanPageHub.tsx`, `components/StandingsHub.tsx`, `components/AdminPanel.tsx`, `components/AuthModal.tsx`, `components/BackgroundUploader.tsx`, `components/CardPreviewModal.tsx`, `components/Login.tsx`, `components/Signup.tsx`, `components/VerifyEmail.tsx`, `components/Navbar.tsx`, `components/SiteTourModal.tsx`

## `2_backend/` — Node.js + Express REST & WebSocket Server
- Entry & middleware: `index.ts`, `middleware/authMiddleware.ts`
- REST routes: `routes/decks.ts`, `routes/cards.ts`, `routes/auth.ts`, `routes/admin.ts`, `routes/forum.ts`, `routes/media.ts`, `routes/ranked.ts`, `routes/shops.ts`, `routes/StartingDecks.json`
- WebSocket & services: `websocket/gameManager.ts`, `services/mailer.ts`, `utils/contentModerator.ts`, `utils/ttlCache.ts`

## `3_engine/` — Core Match & Rules Engine
- `types.ts`: Match, zone, slot, and card state types
- `gameRules.ts`: Turn structure, legality, and rules enforcement
- `effectParser.ts`: Card ability / effect text parsing and resolution

## `4_data/` — Database Schema, Catalog & Sync Scripts
- Core data & DB: `schema.sql`, `cards.json`, `allowed_sets.json`, `db.ts`, `db.js`, `cleanCatalogEffectText.ts`, `masterCatalogSync.ts`
- `backup scripts/`: Seed, sync, and audit scripts (`seedCards.ts`, `cardDBUpdater.ts`, `syncFullDatabaseAndArt.ts`, `auditCardEffects.ts`, etc.)