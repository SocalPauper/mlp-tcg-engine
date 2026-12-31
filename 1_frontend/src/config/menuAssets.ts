export const R2_UI_ASSETS_BASE =
  'https://pub-7c3c4a1adbf240ddbb5c65941361f846.r2.dev/ui_assets';

export const MENU_ASSET_KEYS = {
  background: 'main_menu_background',
  playmat: 'main_menu_playmat',
  play: 'menu_card_play',
  stable: 'menu_card_stable',
  binder: 'menu_card_binder',
  shop: 'menu_card_shop',
  arcade: 'menu_card_arcade',
  standings: 'menu_card_standings',
  account: 'menu_card_account',
} as const;

export type MenuAssetSlot = keyof typeof MENU_ASSET_KEYS;

export function getMenuAssetUrl(
  slot: MenuAssetSlot,
  settings?: Record<string, string>
): string {
  const key = MENU_ASSET_KEYS[slot];
  const version = settings?.[`ui_asset_ver_${key}`];
  return version
    ? `${R2_UI_ASSETS_BASE}/${key}.webp?v=${version}`
    : `${R2_UI_ASSETS_BASE}/${key}.webp`;
}

export const MENU_ASSETS = {
  background: getMenuAssetUrl('background'),
  playmat: getMenuAssetUrl('playmat'),
  cards: {
    hub: getMenuAssetUrl('play'),
    stable: getMenuAssetUrl('stable'),
    collection: getMenuAssetUrl('binder'),
    shop: getMenuAssetUrl('shop'),
    arcade: getMenuAssetUrl('arcade'),
    standings: getMenuAssetUrl('standings'),
    account: getMenuAssetUrl('account'),
  },
} as const;