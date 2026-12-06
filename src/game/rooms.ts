import type { ModelKey } from './assetManifest'

export type CleaningTool = 'wipes' | 'hoover' | 'trash' | 'hands'

export type ItemCategory =
  | 'book'
  | 'mug'
  | 'laundry'
  | 'paper'
  | 'shoe'
  | 'cushion'
  | 'plant'
  | 'teapot'

export type ZoneId =
  | 'bookshelf'
  | 'desk'
  | 'basket'
  | 'bin'
  | 'shoerack'
  | 'sofa'
  | 'plantstand'
  | 'credenza'

export type CategoryMeta = {
  category: ItemCategory
  label: string
  zone: ZoneId
  zoneLabel: string
  modelKey: ModelKey
  color: string
  targetScale: number
  ruleText: string
}

export const CATEGORY_META: Record<ItemCategory, CategoryMeta> = {
  book: {
    category: 'book',
    label: 'Storybook',
    zone: 'bookshelf',
    zoneLabel: 'Bookshelf',
    modelKey: 'prop_book',
    color: '#c95c48',
    targetScale: 0.42,
    ruleText: 'Books → Bookshelf',
  },
  mug: {
    category: 'mug',
    label: 'Ceramic Mug',
    zone: 'desk',
    zoneLabel: 'Desk Tray',
    modelKey: 'prop_mug',
    color: '#e5a24a',
    targetScale: 0.34,
    ruleText: 'Mugs → Desk Tray',
  },
  laundry: {
    category: 'laundry',
    label: 'Knit Sweater',
    zone: 'basket',
    zoneLabel: 'Laundry Basket',
    modelKey: 'prop_laundry',
    color: '#6ca6c1',
    targetScale: 0.48,
    ruleText: 'Laundry → Basket',
  },
  paper: {
    category: 'paper',
    label: 'Paper Stack',
    zone: 'bin',
    zoneLabel: 'Recycle Bin',
    modelKey: 'prop_paper',
    color: '#d8d0be',
    targetScale: 0.36,
    ruleText: 'Papers → Recycle Bin',
  },
  shoe: {
    category: 'shoe',
    label: 'House Slipper',
    zone: 'shoerack',
    zoneLabel: 'Shoe Rack',
    modelKey: 'prop_shoe',
    color: '#7a523c',
    targetScale: 0.42,
    ruleText: 'Slippers → Shoe Rack',
  },
  cushion: {
    category: 'cushion',
    label: 'Throw Cushion',
    zone: 'sofa',
    zoneLabel: 'Velvet Sofa',
    modelKey: 'prop_cushion',
    color: '#d67856',
    targetScale: 0.54,
    ruleText: 'Cushions → Velvet Sofa',
  },
  plant: {
    category: 'plant',
    label: 'Potted Plant',
    zone: 'plantstand',
    zoneLabel: 'Plant Stand',
    modelKey: 'prop_plant',
    color: '#5a9464',
    targetScale: 0.56,
    ruleText: 'Plants → Plant Stand',
  },
  teapot: {
    category: 'teapot',
    label: 'Porcelain Teapot',
    zone: 'credenza',
    zoneLabel: 'Tea Credenza',
    modelKey: 'prop_teapot',
    color: '#c4a97d',
    targetScale: 0.42,
    ruleText: 'Teapots → Tea Credenza',
  },
}

export const ALL_CATEGORIES: readonly ItemCategory[] = [
  'book',
  'mug',
  'laundry',
  'paper',
  'shoe',
  'cushion',
  'plant',
  'teapot',
]

export type ZoneDef = {
  id: ZoneId
  label: string
  accepts: ItemCategory[]
  pos: readonly [number, number, number]
  rotY: number
  size: readonly [number, number, number]
  slots: readonly (readonly [number, number, number])[]
  standOffset: readonly [number, number]
}

export type ClutterSpawn = {
  id: string
  category: ItemCategory
  pos: readonly [number, number, number]
  rotY: number
}

export type StainStyle = 'mud' | 'coffee' | 'grime' | 'window' | 'wine' | 'soot'
export type StainOrientation = 'floor' | 'north' | 'south' | 'east' | 'west'

export type StainDef = {
  id: string
  label: string
  style: StainStyle
  orientation: StainOrientation
  pos: readonly [number, number, number]
  size: readonly [number, number]
  seed: number
}

export type DustStyle = 'crumbs' | 'dust' | 'cobweb' | 'shards' | 'ash' | 'soil'

export type DustDef = {
  id: string
  label: string
  style: DustStyle
  pos: readonly [number, number, number]
  radius: number
  seed: number
}

export type TrashStyle = 'paper' | 'can' | 'box' | 'wrapper' | 'cup'

export type TrashDef = {
  id: string
  label: string
  style: TrashStyle
  pos: readonly [number, number, number]
  rotY: number
}

export type FixKind = 'painting' | 'stool' | 'drawer' | 'lamp'

export type FixDef = {
  id: string
  label: string
  actionLabel: string
  kind: FixKind
  pos: readonly [number, number, number]
  rotY: number
  color?: string
}

export type PoppableKind = 'bubble_wrap' | 'popit'

export type PoppableDef = {
  id: string
  label: string
  kind: PoppableKind
  /** 'trash' for Bubble Wrap (bin after popping all bubbles), or a shelf ZoneId for Silicone Pop-It. */
  target: 'trash' | ZoneId
  targetLabel: string
  pos: readonly [number, number, number]
  rotY: number
}

export type ColliderBox = {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export type RoomDef = {
  index: number
  id: string
  name: string
  subtitle: string
  badge: string
  sizeLabel: string
  width: number
  depth: number
  wallHeight: number
  wallColor: string
  trimColor: string
  floorColor: string
  rugColor: string
  rugSize: readonly [number, number]
  doorPos: readonly [number, number, number]
  playerSpawn: readonly [number, number, number]
  playerYaw: number
  coopSpawns: readonly (readonly [number, number, number, number])[]
  robotStart: readonly [number, number, number]
  zones: readonly ZoneDef[]
  clutter: readonly ClutterSpawn[]
  stains: readonly StainDef[]
  dusts: readonly DustDef[]
  trash: readonly TrashDef[]
  fixes: readonly FixDef[]
  poppables: readonly PoppableDef[]
  tip: string
}

export const ROOMS: readonly RoomDef[] = [
  // ===========================================================================
  // ROOM 1: COZY STUDY NOOK (Small Tutorial Room — 8.6m x 7.4m, 18 Tasks)
  // ===========================================================================
  {
    index: 0,
    id: 'study',
    name: 'Cozy Study Nook',
    subtitle: 'Tutorial Room — Wash stains, hoover dust, pop bubble wrap & organize objects',
    badge: 'Room 1 of 3 · Tutorial',
    sizeLabel: 'Small Study',
    width: 8.6,
    depth: 7.4,
    wallHeight: 3.4,
    wallColor: '#eadbc7',
    trimColor: '#7b5336',
    floorColor: '#9e6f46',
    rugColor: '#9c4e43',
    rugSize: [4.0, 2.9],
    doorPos: [4.26, 0, 0.2],
    playerSpawn: [-1.1, 0, 2.4],
    playerYaw: -0.18,
    coopSpawns: [
      [-1.1, 0, 2.4, -0.18],
      [1.3, 0, 2.4, 0.35],
      [-2.2, 0, 1.4, -0.5],
      [2.1, 0, 1.5, 0.55],
    ],
    robotStart: [-2.6, 0, -1.6],
    tip: '[1] Wipes scrub stains · [2] Hoover sucks dust · [3] Trash Bag bins litter · [4] Hands pop bubbles, fix art & organize [E]',
    zones: [
      {
        id: 'bookshelf',
        label: 'Oak Bookshelf',
        accepts: ['book'],
        pos: [-2.2, 0, -3.18],
        rotY: 0,
        size: [1.9, 2.2, 0.62],
        slots: [
          [-0.52, 0.935, 0.03],
          [0.0, 0.935, 0.03],
          [0.52, 0.935, 0.03],
        ],
        standOffset: [0, 0.92],
      },
      {
        id: 'desk',
        label: 'Writing Desk',
        accepts: ['mug'],
        pos: [1.65, 0, -3.02],
        rotY: 0,
        size: [1.9, 0.86, 0.9],
        slots: [
          [-0.36, 0.9, 0.04],
          [0.16, 0.9, 0.04],
          [-0.1, 0.9, 0.04],
        ],
        standOffset: [0, 1.05],
      },
      {
        id: 'basket',
        label: 'Laundry Basket',
        accepts: ['laundry'],
        pos: [-3.55, 0, 0.55],
        rotY: Math.PI / 2,
        size: [0.85, 0.78, 0.85],
        slots: [
          [0, 0.2, 0],
          [0.04, 0.44, -0.02],
        ],
        standOffset: [0.95, 0],
      },
    ],
    clutter: [
      { id: 's_book_1', category: 'book', pos: [-0.7, 0.02, 0.4], rotY: 0.4 },
      { id: 's_book_2', category: 'book', pos: [0.85, 0.02, -0.65], rotY: -0.9 },
      { id: 's_mug_1', category: 'mug', pos: [0.3, 0.02, 1.15], rotY: 0.7 },
      { id: 's_laundry_1', category: 'laundry', pos: [-2.1, 0.02, 0.9], rotY: -0.4 },
    ],
    stains: [
      { id: 's_stain_mud', label: 'Muddy Bootprints', style: 'mud', orientation: 'floor', pos: [2.55, 0.02, 0.45], size: [1.65, 1.25], seed: 11 },
      { id: 's_stain_coffee', label: 'Spilled Espresso', style: 'coffee', orientation: 'floor', pos: [-0.2, 0.025, -0.9], size: [1.45, 1.35], seed: 23 },
      { id: 's_stain_wall', label: 'Wall Scuff & Grime', style: 'grime', orientation: 'west', pos: [-4.25, 1.45, -1.2], size: [1.45, 1.15], seed: 37 },
      { id: 's_stain_win', label: 'Smudged Study Window', style: 'window', orientation: 'north', pos: [-0.15, 1.78, -3.622], size: [1.55, 1.45], seed: 41 },
    ],
    dusts: [
      { id: 's_dust_cobweb', label: 'Corner Cobweb', style: 'cobweb', pos: [-3.92, 2.75, -3.35], radius: 0.78, seed: 101 },
      { id: 's_dust_crumbs', label: 'Cookie Crumbs', style: 'crumbs', pos: [1.55, 0.02, -1.65], radius: 0.85, seed: 109 },
      { id: 's_dust_bunnies', label: 'Dust Bunnies', style: 'dust', pos: [-1.45, 0.02, -1.95], radius: 0.85, seed: 117 },
      { id: 's_dust_hearth', label: 'Entryway Dirt Pile', style: 'ash', pos: [2.95, 0.02, 2.1], radius: 0.8, seed: 125 },
    ],
    trash: [
      { id: 's_trash_1', label: 'Crumpled Draft', style: 'paper', pos: [2.05, 0.02, -1.3], rotY: 0.5 },
      { id: 's_trash_2', label: 'Empty Soda Tin', style: 'can', pos: [0.8, 0.02, 1.7], rotY: 1.4 },
      { id: 's_trash_3', label: 'Takeout Carton', style: 'box', pos: [-2.4, 0.02, 2.15], rotY: -0.6 },
      { id: 's_trash_4', label: 'Snack Wrapper', style: 'wrapper', pos: [-0.25, 0.02, -2.1], rotY: 2.1 },
    ],
    fixes: [
      { id: 's_fix_paint', label: 'Crooked Portrait', actionLabel: 'Straighten Portrait', kind: 'painting', pos: [3.2, 1.85, -3.63], rotY: 0, color: '#426b7a' },
      { id: 's_fix_stool', label: 'Tipped Reading Stool', actionLabel: 'Right Reading Stool', kind: 'stool', pos: [-2.9, 0, 2.3], rotY: 0.45 },
    ],
    poppables: [
      { id: 's_wrap_1', label: 'Parcel Bubble Wrap', kind: 'bubble_wrap', target: 'trash', targetLabel: 'Trash Bag', pos: [0.95, 0.02, 0.65], rotY: 0.25 },
      { id: 's_popit_1', label: 'Rainbow Pop-It Fidget', kind: 'popit', target: 'bookshelf', targetLabel: 'Oak Bookshelf', pos: [-1.45, 0.02, -0.35], rotY: -0.3 },
    ],
  },

  // ===========================================================================
  // ROOM 2: SUNLIT LIVING PARLOR (Medium Room — 12.2m x 10.0m, 32 Tasks)
  // ===========================================================================
  {
    index: 1,
    id: 'parlor',
    name: 'Sunlit Living Parlor',
    subtitle: 'Bigger room! Scrub stains, hoover cobwebs, pop Pop-Its & tidy up together',
    badge: 'Room 2 of 3 · Medium',
    sizeLabel: 'Living Parlor',
    width: 12.2,
    depth: 10.0,
    wallHeight: 3.7,
    wallColor: '#e9dfd1',
    trimColor: '#6d4b33',
    floorColor: '#a6794f',
    rugColor: '#3f6c68',
    rugSize: [5.6, 3.8],
    doorPos: [6.06, 0, 0.4],
    playerSpawn: [-4.6, 0, 0.6],
    playerYaw: -Math.PI / 2,
    coopSpawns: [
      [-4.6, 0, 0.6, -Math.PI / 2],
      [-4.5, 0, -1.1, -Math.PI / 2 + 0.25],
      [-4.4, 0, 2.1, -Math.PI / 2 - 0.25],
      [-3.3, 0, 3.2, -Math.PI / 3],
    ],
    robotStart: [-3.4, 0, -2.6],
    tip: 'Press [Q] or [Right-Click] for Dirt Sense to highlight remaining stains, cobwebs, trash & crooked art!',
    zones: [
      {
        id: 'bookshelf',
        label: 'Parlor Bookshelf',
        accepts: ['book'],
        pos: [-3.8, 0, -4.48],
        rotY: 0,
        size: [2.1, 2.4, 0.64],
        slots: [
          [-0.52, 0.935, 0.03],
          [0.0, 0.935, 0.03],
          [0.52, 0.935, 0.03],
        ],
        standOffset: [0, 0.98],
      },
      {
        id: 'sofa',
        label: 'Velvet Sofa',
        accepts: ['cushion'],
        pos: [0.2, 0, -4.15],
        rotY: 0,
        size: [2.9, 1.05, 1.15],
        slots: [
          [-0.78, 0.562, 0.08],
          [0.0, 0.562, 0.08],
          [0.78, 0.562, 0.08],
        ],
        standOffset: [0, 1.25],
      },
      {
        id: 'desk',
        label: 'Coffee Sideboard',
        accepts: ['mug'],
        pos: [4.2, 0, -4.25],
        rotY: 0,
        size: [1.85, 0.88, 0.92],
        slots: [
          [-0.36, 0.9, 0.04],
          [0.16, 0.9, 0.04],
          [-0.1, 0.9, 0.04],
        ],
        standOffset: [0, 1.05],
      },
      {
        id: 'plantstand',
        label: 'Window Plant Stand',
        accepts: ['plant'],
        pos: [-5.3, 0, -2.55],
        rotY: Math.PI / 2,
        size: [1.16, 0.86, 0.84],
        slots: [
          [-0.28, 0.86, 0],
          [0.28, 0.86, 0],
        ],
        standOffset: [1.05, 0],
      },
      {
        id: 'shoerack',
        label: 'Entry Shoe Rack',
        accepts: ['shoe'],
        pos: [4.25, 0, 4.35],
        rotY: Math.PI,
        size: [1.65, 0.72, 0.68],
        slots: [
          [-0.4, 0.35, 0],
          [0.4, 0.35, 0],
        ],
        standOffset: [0, -0.96],
      },
      {
        id: 'basket',
        label: 'Woven Hamper',
        accepts: ['laundry'],
        pos: [-4.9, 0, 3.65],
        rotY: Math.PI / 2,
        size: [0.88, 0.8, 0.88],
        slots: [
          [0, 0.2, 0],
          [0.04, 0.44, -0.02],
        ],
        standOffset: [1.0, 0],
      },
    ],
    clutter: [
      { id: 'p_book_1', category: 'book', pos: [-2.1, 0.02, -1.3], rotY: 0.6 },
      { id: 'p_book_2', category: 'book', pos: [1.4, 0.02, 2.2], rotY: -0.7 },
      { id: 'p_mug_1', category: 'mug', pos: [2.4, 0.02, -1.9], rotY: 0.9 },
      { id: 'p_laundry_1', category: 'laundry', pos: [-2.6, 0.02, 2.7], rotY: 0.25 },
      { id: 'p_cushion_1', category: 'cushion', pos: [-0.8, 0.02, -1.5], rotY: 0.45 },
      { id: 'p_cushion_2', category: 'cushion', pos: [1.65, 0.02, -0.4], rotY: -1.1 },
      { id: 'p_plant_1', category: 'plant', pos: [-3.4, 0.02, -0.6], rotY: 0.5 },
      { id: 'p_shoe_1', category: 'shoe', pos: [3.2, 0.02, 1.9], rotY: 1.4 },
    ],
    stains: [
      { id: 'p_stain_1', label: 'Muddy Parlor Tracks', style: 'mud', orientation: 'floor', pos: [-2.8, 0.02, 0.7], size: [1.85, 1.35], seed: 201 },
      { id: 'p_stain_2', label: 'Spilled Tea Ring', style: 'coffee', orientation: 'floor', pos: [0.4, 0.025, 0.2], size: [1.55, 1.45], seed: 209 },
      { id: 'p_stain_3', label: 'Berry Juice Splatter', style: 'wine', orientation: 'floor', pos: [2.9, 0.02, -0.9], size: [1.5, 1.3], seed: 217 },
      { id: 'p_stain_4', label: 'Soot Smudge', style: 'soot', orientation: 'south', pos: [-0.4, 1.35, 4.94], size: [1.65, 1.2], seed: 225 },
      { id: 'p_stain_5', label: 'Grimy West Window', style: 'window', orientation: 'west', pos: [-6.022, 1.9, -0.9], size: [1.65, 1.55], seed: 233 },
      { id: 'p_stain_6', label: 'North Bay Window Grime', style: 'window', orientation: 'north', pos: [2.4, 1.9, -4.922], size: [1.65, 1.55], seed: 241 },
      { id: 'p_stain_7', label: 'Sticky Hallway Print', style: 'grime', orientation: 'east', pos: [6.04, 1.45, -2.5], size: [1.45, 1.15], seed: 249 },
    ],
    dusts: [
      { id: 'p_dust_1', label: 'NW Ceiling Cobweb', style: 'cobweb', pos: [-5.7, 3.05, -4.6], radius: 0.85, seed: 301 },
      { id: 'p_dust_2', label: 'NE Corner Cobweb', style: 'cobweb', pos: [5.7, 3.0, -4.6], radius: 0.85, seed: 309 },
      { id: 'p_dust_3', label: 'Sofa Crumbs', style: 'crumbs', pos: [-0.2, 0.02, -2.55], radius: 0.9, seed: 317 },
      { id: 'p_dust_4', label: 'Spilled Potting Soil', style: 'soil', pos: [-3.9, 0.02, -1.9], radius: 0.9, seed: 325 },
      { id: 'p_dust_5', label: 'Rug Dust Bunnies', style: 'dust', pos: [1.8, 0.02, 1.3], radius: 0.9, seed: 333 },
      { id: 'p_dust_6', label: 'Entryway Grit', style: 'ash', pos: [4.6, 0.02, 0.45], radius: 0.85, seed: 341 },
      { id: 'p_dust_7', label: 'Broken Cup Shards', style: 'shards', pos: [3.8, 0.02, -2.6], radius: 0.85, seed: 349 },
    ],
    trash: [
      { id: 'p_trash_1', label: 'Pizza Box', style: 'box', pos: [-1.4, 0.02, 1.5], rotY: 0.3 },
      { id: 'p_trash_2', label: 'Empty Fizzy Can', style: 'can', pos: [0.9, 0.02, -2.2], rotY: -0.9 },
      { id: 'p_trash_3', label: 'Crumpled Magazine', style: 'paper', pos: [-3.1, 0.02, 3.1], rotY: 1.1 },
      { id: 'p_trash_4', label: 'Paper Coffee Cup', style: 'cup', pos: [3.9, 0.02, -1.2], rotY: 0.4 },
      { id: 'p_trash_5', label: 'Candy Wrapper', style: 'wrapper', pos: [-0.5, 0.02, 3.5], rotY: -1.6 },
      { id: 'p_trash_6', label: 'Junk Flyer', style: 'paper', pos: [4.8, 0.02, 2.3], rotY: 2.2 },
    ],
    fixes: [
      { id: 'p_fix_paint1', label: 'Crooked Landscape', actionLabel: 'Straighten Landscape', kind: 'painting', pos: [-1.7, 2.0, -4.93], rotY: 0, color: '#51796a' },
      { id: 'p_fix_paint2', label: 'Tilted Floral Canvas', actionLabel: 'Straighten Canvas', kind: 'painting', pos: [2.2, 2.0, 4.93], rotY: Math.PI, color: '#a86454' },
      { id: 'p_fix_stool', label: 'Tipped Velvet Stool', actionLabel: 'Right Stool', kind: 'stool', pos: [-1.9, 0, 3.1], rotY: -0.6 },
      { id: 'p_fix_lamp', label: 'Switched-Off Floor Lamp', actionLabel: 'Switch On Lamp', kind: 'lamp', pos: [-4.95, 0, -3.95], rotY: 0 },
    ],
    poppables: [
      { id: 'p_wrap_1', label: 'Shipping Bubble Wrap', kind: 'bubble_wrap', target: 'trash', targetLabel: 'Trash Bag', pos: [-1.5, 0.02, 0.2], rotY: 0.4 },
      { id: 'p_wrap_2', label: 'Fragile Parcel Wrap', kind: 'bubble_wrap', target: 'trash', targetLabel: 'Trash Bag', pos: [2.7, 0.02, 1.0], rotY: -0.6 },
      { id: 'p_popit_1', label: 'Pastel Pop-It Toy', kind: 'popit', target: 'bookshelf', targetLabel: 'Parlor Bookshelf', pos: [-0.2, 0.02, 1.9], rotY: 0.2 },
    ],
  },

  // ===========================================================================
  // ROOM 3: GRAND MANSION HALL (Grand Finale — 15.6m x 12.4m, 45 Tasks)
  // ===========================================================================
  {
    index: 2,
    id: 'hall',
    name: 'Grand Mansion Hall',
    subtitle: 'The huge manor showcase! Wash, hoover, pop & tidy every corner of the grand hall',
    badge: 'Room 3 of 3 · Grand Hall',
    sizeLabel: 'Grand Hall',
    width: 15.6,
    depth: 12.4,
    wallHeight: 4.3,
    wallColor: '#eee3d3',
    trimColor: '#69472e',
    floorColor: '#9b6c42',
    rugColor: '#7b3e48',
    rugSize: [7.6, 4.8],
    doorPos: [7.76, 0, 0],
    playerSpawn: [-6.1, 0, 0.2],
    playerYaw: -Math.PI / 2,
    coopSpawns: [
      [-6.1, 0, 0.2, -Math.PI / 2],
      [-5.9, 0, -1.6, -Math.PI / 2 + 0.2],
      [-5.9, 0, 2.0, -Math.PI / 2 - 0.2],
      [-4.6, 0, 3.8, -Math.PI / 3],
    ],
    robotStart: [-4.4, 0, -3.5],
    tip: 'Grand Finale! Scrub, hoover, pop every bubble, and organize every corner of the Grand Hall!',
    zones: [
      {
        id: 'bookshelf',
        label: 'Grand Library Case',
        accepts: ['book'],
        pos: [-5.1, 0, -5.65],
        rotY: 0,
        size: [2.25, 2.6, 0.68],
        slots: [
          [-0.52, 0.935, 0.03],
          [0.0, 0.935, 0.03],
          [0.52, 0.935, 0.03],
        ],
        standOffset: [0, 1.05],
      },
      {
        id: 'sofa',
        label: 'Manor Lounge Sofa',
        accepts: ['cushion'],
        pos: [-1.0, 0, -5.28],
        rotY: 0,
        size: [3.1, 1.08, 1.18],
        slots: [
          [-0.78, 0.562, 0.08],
          [0.0, 0.562, 0.08],
          [0.78, 0.562, 0.08],
        ],
        standOffset: [0, 1.28],
      },
      {
        id: 'credenza',
        label: 'Royal Tea Credenza',
        accepts: ['teapot'],
        pos: [3.2, 0, -5.52],
        rotY: 0,
        size: [2.0, 0.94, 0.88],
        slots: [
          [-0.45, 0.98, 0],
          [0.45, 0.98, 0],
        ],
        standOffset: [0, 1.05],
      },
      {
        id: 'desk',
        label: 'Butler Desk',
        accepts: ['mug'],
        pos: [6.4, 0, -3.5],
        rotY: -Math.PI / 2,
        size: [1.85, 0.88, 0.9],
        slots: [
          [-0.36, 0.9, 0.04],
          [0.16, 0.9, 0.04],
          [-0.1, 0.9, 0.04],
        ],
        standOffset: [-1.1, 0],
      },
      {
        id: 'plantstand',
        label: 'Conservatory Stand',
        accepts: ['plant'],
        pos: [-6.85, 0, -3.4],
        rotY: Math.PI / 2,
        size: [1.16, 0.86, 0.84],
        slots: [
          [-0.28, 0.86, 0],
          [0.28, 0.86, 0],
        ],
        standOffset: [1.1, 0],
      },
      {
        id: 'basket',
        label: 'Linen Hamper',
        accepts: ['laundry'],
        pos: [-6.3, 0, 4.5],
        rotY: Math.PI / 2,
        size: [0.92, 0.82, 0.92],
        slots: [
          [0, 0.2, 0],
          [0.04, 0.44, -0.02],
        ],
        standOffset: [1.05, 0],
      },
      {
        id: 'shoerack',
        label: 'Vestibule Shoe Rack',
        accepts: ['shoe'],
        pos: [4.6, 0, 5.55],
        rotY: Math.PI,
        size: [1.75, 0.74, 0.7],
        slots: [
          [-0.4, 0.35, 0],
          [0.4, 0.35, 0],
        ],
        standOffset: [0, -1.0],
      },
      {
        id: 'bin',
        label: 'Paper Recycle Bin',
        accepts: ['paper'],
        pos: [-1.8, 0, 5.45],
        rotY: Math.PI,
        size: [0.82, 0.82, 0.82],
        slots: [
          [0, 0.14, 0],
          [0.03, 0.38, 0.02],
        ],
        standOffset: [0, -0.95],
      },
    ],
    clutter: [
      { id: 'h_book_1', category: 'book', pos: [-3.5, 0.02, -2.1], rotY: 0.4 },
      { id: 'h_book_2', category: 'book', pos: [0.6, 0.02, 2.7], rotY: -0.9 },
      { id: 'h_teapot_1', category: 'teapot', pos: [2.4, 0.02, -2.5], rotY: 0.7 },
      { id: 'h_teapot_2', category: 'teapot', pos: [4.2, 0.02, 0.9], rotY: -0.5 },
      { id: 'h_cushion_1', category: 'cushion', pos: [-1.4, 0.02, -2.3], rotY: 0.5 },
      { id: 'h_cushion_2', category: 'cushion', pos: [1.1, 0.02, -0.8], rotY: -0.8 },
      { id: 'h_mug_1', category: 'mug', pos: [4.1, 0.02, -2.8], rotY: 1.2 },
      { id: 'h_plant_1', category: 'plant', pos: [-4.8, 0.02, -0.4], rotY: 0.3 },
      { id: 'h_plant_2', category: 'plant', pos: [-3.9, 0.02, 3.1], rotY: 1.7 },
      { id: 'h_laundry_1', category: 'laundry', pos: [-4.2, 0.02, 2.3], rotY: -0.4 },
      { id: 'h_shoe_1', category: 'shoe', pos: [3.2, 0.02, 3.4], rotY: 1.1 },
      { id: 'h_paper_1', category: 'paper', pos: [-0.8, 0.02, 3.6], rotY: 0.8 },
    ],
    stains: [
      { id: 'h_stain_1', label: 'Muddy Entrance Trail', style: 'mud', orientation: 'floor', pos: [-4.2, 0.02, 0.6], size: [1.95, 1.45], seed: 401 },
      { id: 'h_stain_2', label: 'Spilled Claret Wine', style: 'wine', orientation: 'floor', pos: [-0.4, 0.025, 0.4], size: [1.75, 1.55], seed: 409 },
      { id: 'h_stain_3', label: 'Banquet Gravy Splatter', style: 'coffee', orientation: 'floor', pos: [2.8, 0.025, -1.2], size: [1.65, 1.4], seed: 417 },
      { id: 'h_stain_4', label: 'Boot Mud by Doors', style: 'mud', orientation: 'floor', pos: [5.5, 0.02, 0.3], size: [1.8, 1.4], seed: 425 },
      { id: 'h_stain_5', label: 'Tea Ring on Runner', style: 'coffee', orientation: 'floor', pos: [1.6, 0.025, 2.9], size: [1.55, 1.35], seed: 433 },
      { id: 'h_stain_6', label: 'Hearth Soot Patch', style: 'soot', orientation: 'south', pos: [1.2, 1.45, 6.14], size: [1.8, 1.3], seed: 441 },
      { id: 'h_stain_7', label: 'Wall Handprints', style: 'grime', orientation: 'west', pos: [-7.74, 1.55, 2.5], size: [1.55, 1.2], seed: 449 },
      { id: 'h_stain_8', label: 'Grimy West Bay Window', style: 'window', orientation: 'west', pos: [-7.722, 2.1, -1.2], size: [1.7, 1.65], seed: 457 },
      { id: 'h_stain_9', label: 'North Tall Window Smudge', style: 'window', orientation: 'north', pos: [5.2, 2.1, -6.122], size: [1.7, 1.65], seed: 465 },
      { id: 'h_stain_10', label: 'East Entry Smudge', style: 'grime', orientation: 'east', pos: [7.74, 1.5, 3.2], size: [1.55, 1.25], seed: 473 },
    ],
    dusts: [
      { id: 'h_dust_1', label: 'NW Gallery Cobweb', style: 'cobweb', pos: [-7.3, 3.55, -5.8], radius: 0.9, seed: 501 },
      { id: 'h_dust_2', label: 'NE Gallery Cobweb', style: 'cobweb', pos: [7.3, 3.5, -5.8], radius: 0.9, seed: 509 },
      { id: 'h_dust_3', label: 'SW Corner Cobweb', style: 'cobweb', pos: [-7.3, 3.4, 5.8], radius: 0.85, seed: 517 },
      { id: 'h_dust_4', label: 'Shattered Teacup Shards', style: 'shards', pos: [3.4, 0.02, -3.5], radius: 0.9, seed: 525 },
      { id: 'h_dust_5', label: 'Pastry Crumbs', style: 'crumbs', pos: [-1.1, 0.02, -3.2], radius: 0.95, seed: 533 },
      { id: 'h_dust_6', label: 'Conservatory Soil Pile', style: 'soil', pos: [-5.5, 0.02, -2.5], radius: 0.95, seed: 541 },
      { id: 'h_dust_7', label: 'Grand Rug Dust Drift', style: 'dust', pos: [0.3, 0.02, 1.6], radius: 0.95, seed: 549 },
      { id: 'h_dust_8', label: 'Fireplace Ash Scatter', style: 'ash', pos: [1.1, 0.02, 4.7], radius: 0.9, seed: 557 },
      { id: 'h_dust_9', label: 'Vestibule Grit', style: 'dust', pos: [5.7, 0.02, 3.6], radius: 0.9, seed: 565 },
      { id: 'h_dust_10', label: 'Snack Crumb Trail', style: 'crumbs', pos: [-3.0, 0.02, 4.2], radius: 0.9, seed: 573 },
    ],
    trash: [
      { id: 'h_trash_1', label: 'Banquet Delivery Box', style: 'box', pos: [-2.4, 0.02, 1.2], rotY: 0.4 },
      { id: 'h_trash_2', label: 'Empty Cider Tin', style: 'can', pos: [1.7, 0.02, -2.2], rotY: -0.7 },
      { id: 'h_trash_3', label: 'Crumpled Menu', style: 'paper', pos: [4.8, 0.02, -1.5], rotY: 1.2 },
      { id: 'h_trash_4', label: 'Takeaway Cup', style: 'cup', pos: [-4.6, 0.02, 3.8], rotY: 0.5 },
      { id: 'h_trash_5', label: 'Foil Wrapper', style: 'wrapper', pos: [0.1, 0.02, -1.6], rotY: -1.1 },
      { id: 'h_trash_6', label: 'Cardboard Carton', style: 'box', pos: [5.3, 0.02, 2.0], rotY: 0.9 },
      { id: 'h_trash_7', label: 'Torn Invitation', style: 'paper', pos: [-1.8, 0.02, 4.4], rotY: 2.0 },
      { id: 'h_trash_8', label: 'Empty Soda Tin', style: 'can', pos: [2.9, 0.02, 4.2], rotY: -0.3 },
    ],
    fixes: [
      { id: 'h_fix_paint1', label: 'Crooked Manor Portrait', actionLabel: 'Straighten Portrait', kind: 'painting', pos: [-3.1, 2.25, -6.13], rotY: 0, color: '#456a7c' },
      { id: 'h_fix_paint2', label: 'Tilted Seascape', actionLabel: 'Straighten Seascape', kind: 'painting', pos: [1.1, 2.25, -6.13], rotY: 0, color: '#587d6c' },
      { id: 'h_fix_stool1', label: 'Tipped Banquet Stool', actionLabel: 'Right Banquet Stool', kind: 'stool', pos: [-2.7, 0, -0.5], rotY: 0.6 },
      { id: 'h_fix_stool2', label: 'Knockover Velvet Stool', actionLabel: 'Right Velvet Stool', kind: 'stool', pos: [3.8, 0, 2.1], rotY: -0.8 },
      { id: 'h_fix_lamp', label: 'Unlit Grand Standing Lamp', actionLabel: 'Switch On Lamp', kind: 'lamp', pos: [6.4, 0, 4.9], rotY: 0 },
    ],
    poppables: [
      { id: 'h_wrap_1', label: 'Crate Bubble Wrap', kind: 'bubble_wrap', target: 'trash', targetLabel: 'Trash Bag', pos: [-2.1, 0.02, -0.9], rotY: 0.3 },
      { id: 'h_wrap_2', label: 'Gallery Bubble Sheet', kind: 'bubble_wrap', target: 'trash', targetLabel: 'Trash Bag', pos: [3.4, 0.02, 0.2], rotY: -0.45 },
      { id: 'h_popit_1', label: 'Jumbo Rainbow Pop-It', kind: 'popit', target: 'bookshelf', targetLabel: 'Grand Library Case', pos: [-1.1, 0.02, 1.4], rotY: 0.15 },
      { id: 'h_popit_2', label: 'Mint Silicone Pop-It', kind: 'popit', target: 'desk', targetLabel: 'Butler Desk', pos: [4.5, 0.02, -1.6], rotY: -0.2 },
    ],
  },
]

export function getRoomTaskTotal(room: RoomDef): number {
  return (
    room.stains.length +
    room.dusts.length +
    room.trash.length +
    room.fixes.length +
    room.clutter.length +
    room.poppables.length
  )
}

/** Exact resting Y height on the floor or woven center rug at world (x, z), preventing any floating gap. */
export function getFloorSurfaceY(room: RoomDef, x: number, z: number): number {
  const halfRugW = room.rugSize[0] * 0.5
  const halfRugD = room.rugSize[1] * 0.5
  const onRug = Math.abs(x) <= halfRugW && Math.abs(z - 0.15) <= halfRugD
  return onRug ? 0.02 : 0.0
}

/** Compute horizontal collision boxes for furniture pieces in a room. */
export function getRoomColliders(room: RoomDef): ColliderBox[] {
  const boxes: ColliderBox[] = []
  for (const z of room.zones) {
    const rotated = Math.abs(Math.sin(z.rotY)) > 0.5
    const halfX = (rotated ? z.size[2] : z.size[0]) * 0.5
    const halfZ = (rotated ? z.size[0] : z.size[2]) * 0.5
    boxes.push({
      minX: z.pos[0] - halfX,
      maxX: z.pos[0] + halfX,
      minZ: z.pos[2] - halfZ,
      maxZ: z.pos[2] + halfZ,
    })
  }
  return boxes
}
