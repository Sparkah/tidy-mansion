/**
 * Room layouts, object categories, furniture drop zones, and initial clutter placements
 * for Tidy Mansion. Progression moves from a small tutorial room into progressively bigger rooms.
 */

export type ItemCategory =
  | 'book'
  | 'mug'
  | 'paper'
  | 'laundry'
  | 'shoe'
  | 'cushion'
  | 'plant'
  | 'teapot'

export type CategoryMeta = {
  id: ItemCategory
  label: string
  zoneLabel: string
  modelKey: string
  /** Target rendered bounding-box largest dimension in meters. */
  targetSize: number
  accentHex: string
  /** Short friendly rule text shown in Robot Memory. */
  ruleText: string
}

export const CATEGORIES: Record<ItemCategory, CategoryMeta> = {
  book: {
    id: 'book',
    label: 'Storybook',
    zoneLabel: 'Bookshelf',
    modelKey: 'prop_book',
    targetSize: 0.42,
    accentHex: '#b9414c',
    ruleText: 'Books → Bookshelf',
  },
  mug: {
    id: 'mug',
    label: 'Ceramic Mug',
    zoneLabel: 'Desk Tray',
    modelKey: 'prop_mug',
    targetSize: 0.30,
    accentHex: '#2f9e95',
    ruleText: 'Mugs → Tray',
  },
  paper: {
    id: 'paper',
    label: 'Crumpled Paper',
    zoneLabel: 'Waste Bin',
    modelKey: 'prop_paper',
    targetSize: 0.28,
    accentHex: '#d8cfc0',
    ruleText: 'Paper → Waste Bin',
  },
  laundry: {
    id: 'laundry',
    label: 'Knit Sweater',
    zoneLabel: 'Laundry Basket',
    modelKey: 'prop_laundry',
    targetSize: 0.50,
    accentHex: '#d96b43',
    ruleText: 'Clothes → Laundry Basket',
  },
  shoe: {
    id: 'shoe',
    label: 'House Slipper',
    zoneLabel: 'Shoe Rack',
    modelKey: 'prop_shoe',
    targetSize: 0.38,
    accentHex: '#3c5a99',
    ruleText: 'Slippers → Shoe Rack',
  },
  cushion: {
    id: 'cushion',
    label: 'Throw Cushion',
    zoneLabel: 'Velvet Sofa',
    modelKey: 'prop_cushion',
    targetSize: 0.54,
    accentHex: '#d9a438',
    ruleText: 'Cushions → Velvet Sofa',
  },
  plant: {
    id: 'plant',
    label: 'Potted Plant',
    zoneLabel: 'Plant Stand',
    modelKey: 'prop_plant',
    targetSize: 0.50,
    accentHex: '#3d9960',
    ruleText: 'Plants → Plant Stand',
  },
  teapot: {
    id: 'teapot',
    label: 'Porcelain Teapot',
    zoneLabel: 'Tea Credenza',
    modelKey: 'prop_teapot',
    targetSize: 0.44,
    accentHex: '#3b67b5',
    ruleText: 'Teapots → Tea Credenza',
  },
}

export const ALL_CATEGORIES: ItemCategory[] = [
  'book',
  'mug',
  'paper',
  'laundry',
  'shoe',
  'cushion',
  'plant',
  'teapot',
]

export type Vec3Tuple = [number, number, number]

export type ZoneStyle =
  | 'bookshelf'
  | 'desk'
  | 'wastebin'
  | 'laundry_basket'
  | 'shoe_rack'
  | 'sofa'
  | 'plant_stand'
  | 'tea_credenza'

export type ZoneDef = {
  id: string
  category: ItemCategory
  label: string
  style: ZoneStyle
  pos: Vec3Tuple
  rotY: number
  /** Interaction radius for click/hover glow & robot arrival. */
  radius: number
  /** Where the helper robot stands when placing an item into this zone. */
  robotStandOffset: Vec3Tuple
  /** Neat local slot offsets (relative to zone origin & rotY) for placed objects. */
  slots: Vec3Tuple[]
}

export type ClutterItemDef = {
  id: string
  category: ItemCategory
  pos: Vec3Tuple
  rotY: number
  /** Subtle tint multiplier to make duplicate items feel varied & natural. */
  tintHex?: string
}

export type RoomPalette = {
  wallUpper: string
  wallLower: string
  trim: string
  floorBase: string
  floorPlank: string
  rugMain: string
  rugBorder: string
  ambient: string
  sun: string
  fog: string
}

export type RoomDef = {
  index: number
  id: string
  name: string
  subtitle: string
  sizeLabel: string
  isTutorial: boolean
  /** Floor interior width (X) and depth (Z) in meters. */
  width: number
  depth: number
  wallHeight: number
  /** Default camera orbit framing. */
  cameraTarget: Vec3Tuple
  cameraDistance: number
  cameraPitch: number
  cameraYaw: number
  /** Helper robot starting position in the room. */
  robotStart: Vec3Tuple
  /** Mansion exit door position on the back wall (z = -depth/2). */
  doorX: number
  palette: RoomPalette
  zones: ZoneDef[]
  items: ClutterItemDef[]
}

export const ROOMS: RoomDef[] = [
  // ─── ROOM 1: SMALL TUTORIAL ROOM ──────────────────────────────────────────
  {
    index: 0,
    id: 'cozy-study',
    name: 'Cozy Study Nook',
    subtitle: 'Small Tutorial Room — Show Pip where everyday items belong!',
    sizeLabel: 'Small Room',
    isTutorial: true,
    width: 7.4,
    depth: 6.4,
    wallHeight: 3.5,
    cameraTarget: [0, 0.75, 0.1],
    cameraDistance: 9.2,
    cameraPitch: 0.64,
    cameraYaw: 0.48,
    robotStart: [0.3, 0, -0.5],
    doorX: 0,
    palette: {
      wallUpper: '#f4ead8',
      wallLower: '#8a5d3b',
      trim: '#e5d3b3',
      floorBase: '#b8834d',
      floorPlank: '#a36f3b',
      rugMain: '#b85a46',
      rugBorder: '#e5b869',
      ambient: '#fff2de',
      sun: '#ffe8bf',
      fog: '#2d2438',
    },
    zones: [
      {
        id: 'r1-bookshelf',
        category: 'book',
        label: 'Bookshelf',
        style: 'bookshelf',
        pos: [-2.45, 0, -2.55],
        rotY: 0,
        radius: 1.05,
        robotStandOffset: [0, 0, 1.05],
        slots: [
          [-0.42, 0.96, 0.04],
          [0.05, 0.96, 0.04],
          [0.45, 1.54, 0.04],
        ],
      },
      {
        id: 'r1-desk',
        category: 'mug',
        label: 'Study Desk Tray',
        style: 'desk',
        pos: [2.35, 0, -2.25],
        rotY: 0,
        radius: 1.15,
        robotStandOffset: [0, 0, 1.15],
        slots: [
          [-0.36, 0.84, 0.08],
          [0.08, 0.84, 0.08],
        ],
      },
      {
        id: 'r1-wastebin',
        category: 'paper',
        label: 'Waste Bin',
        style: 'wastebin',
        pos: [3.05, 0, -0.85],
        rotY: -Math.PI / 2,
        radius: 0.72,
        robotStandOffset: [-0.82, 0, 0],
        slots: [
          [0, 0.34, 0],
          [0.08, 0.42, -0.05],
        ],
      },
      {
        id: 'r1-laundry',
        category: 'laundry',
        label: 'Laundry Basket',
        style: 'laundry_basket',
        pos: [-2.95, 0, 1.45],
        rotY: Math.PI / 2,
        radius: 0.82,
        robotStandOffset: [0.92, 0, 0],
        slots: [
          [0, 0.48, 0],
          [0.05, 0.62, 0.04],
        ],
      },
    ],
    items: [
      { id: 'r1-book-1', category: 'book', pos: [-0.95, 0, 1.35], rotY: 0.42 },
      { id: 'r1-book-2', category: 'book', pos: [0.85, 0, 1.85], rotY: -0.7, tintHex: '#f5d8c8' },
      { id: 'r1-mug-1', category: 'mug', pos: [1.55, 0, 0.45], rotY: 0.8 },
      { id: 'r1-paper-1', category: 'paper', pos: [1.95, 0, 1.75], rotY: 1.2 },
      { id: 'r1-laundry-1', category: 'laundry', pos: [-1.45, 0, 2.05], rotY: -0.35 },
    ],
  },

  // ─── ROOM 2: BIGGER LIVING PARLOR ─────────────────────────────────────────
  {
    index: 1,
    id: 'living-parlor',
    name: 'Sunlit Living Parlor',
    subtitle: 'Bigger Room — Pip remembers earlier rules! Teach 3 new home zones.',
    sizeLabel: 'Medium Room',
    isTutorial: false,
    width: 11.2,
    depth: 9.0,
    wallHeight: 3.9,
    cameraTarget: [0, 0.8, 0.2],
    cameraDistance: 13.0,
    cameraPitch: 0.66,
    cameraYaw: 0.46,
    robotStart: [0, 0, -2.2],
    doorX: 0,
    palette: {
      wallUpper: '#edf1e4',
      wallLower: '#5e705c',
      trim: '#e8dfc9',
      floorBase: '#9b6b43',
      floorPlank: '#855834',
      rugMain: '#386e6c',
      rugBorder: '#e2be72',
      ambient: '#f4f7ec',
      sun: '#ffebc4',
      fog: '#252c36',
    },
    zones: [
      {
        id: 'r2-bookshelf',
        category: 'book',
        label: 'Parlor Bookcase',
        style: 'bookshelf',
        pos: [-3.6, 0, -3.85],
        rotY: 0,
        radius: 1.05,
        robotStandOffset: [0, 0, 1.05],
        slots: [
          [-0.42, 0.96, 0.04],
          [0.05, 0.96, 0.04],
          [0.45, 1.54, 0.04],
        ],
      },
      {
        id: 'r2-desk',
        category: 'mug',
        label: 'Coffee Table Tray',
        style: 'desk',
        pos: [3.4, 0, -3.65],
        rotY: 0,
        radius: 1.15,
        robotStandOffset: [0, 0, 1.15],
        slots: [
          [-0.36, 0.84, 0.08],
          [0.08, 0.84, 0.08],
          [0.42, 0.84, -0.08],
        ],
      },
      {
        id: 'r2-sofa',
        category: 'cushion',
        label: 'Velvet Sofa',
        style: 'sofa',
        pos: [-4.65, 0, 0.25],
        rotY: Math.PI / 2,
        radius: 1.3,
        robotStandOffset: [1.3, 0, 0],
        slots: [
          [-0.65, 0.62, 0.06],
          [0.0, 0.62, 0.06],
          [0.65, 0.62, 0.06],
        ],
      },
      {
        id: 'r2-plant-stand',
        category: 'plant',
        label: 'Sunny Plant Stand',
        style: 'plant_stand',
        pos: [4.75, 0, -0.6],
        rotY: -Math.PI / 2,
        radius: 0.95,
        robotStandOffset: [-1.05, 0, 0],
        slots: [
          [-0.38, 0.88, 0],
          [0.38, 0.88, 0],
        ],
      },
      {
        id: 'r2-shoe-rack',
        category: 'shoe',
        label: 'Foyer Shoe Rack',
        style: 'shoe_rack',
        pos: [4.65, 0, 2.35],
        rotY: -Math.PI / 2,
        radius: 0.95,
        robotStandOffset: [-1.05, 0, 0],
        slots: [
          [-0.45, 0.34, 0.04],
          [0.05, 0.34, 0.04],
          [0.48, 0.34, 0.04],
        ],
      },
      {
        id: 'r2-laundry',
        category: 'laundry',
        label: 'Laundry Hamper',
        style: 'laundry_basket',
        pos: [-4.65, 0, 3.05],
        rotY: Math.PI / 2,
        radius: 0.85,
        robotStandOffset: [0.95, 0, 0],
        slots: [
          [0, 0.48, 0],
          [0.06, 0.64, -0.04],
        ],
      },
      {
        id: 'r2-wastebin',
        category: 'paper',
        label: 'Brass Waste Bin',
        style: 'wastebin',
        pos: [2.25, 0, 3.45],
        rotY: Math.PI,
        radius: 0.72,
        robotStandOffset: [0, 0, -0.85],
        slots: [
          [0, 0.34, 0],
          [-0.06, 0.42, 0.05],
        ],
      },
    ],
    items: [
      // Known rules from Room 1 — Pip can help immediately!
      { id: 'r2-book-1', category: 'book', pos: [-1.6, 0, 0.6], rotY: 0.5 },
      { id: 'r2-book-2', category: 'book', pos: [1.3, 0, -1.2], rotY: -0.9, tintHex: '#e8d8ff' },
      { id: 'r2-mug-1', category: 'mug', pos: [-0.4, 0, 1.9], rotY: 0.2 },
      { id: 'r2-paper-1', category: 'paper', pos: [1.9, 0, 1.4], rotY: 1.1 },
      { id: 'r2-paper-2', category: 'paper', pos: [-1.9, 0, 2.7], rotY: -0.4 },
      { id: 'r2-laundry-1', category: 'laundry', pos: [-2.6, 0, 1.5], rotY: 0.8 },
      // Brand-new Room 2 categories to teach Pip!
      { id: 'r2-cushion-1', category: 'cushion', pos: [-2.1, 0, -0.8], rotY: 0.35 },
      { id: 'r2-cushion-2', category: 'cushion', pos: [0.4, 0, 0.4], rotY: -0.65, tintHex: '#f5d2a4' },
      { id: 'r2-plant-1', category: 'plant', pos: [2.5, 0, -1.7], rotY: 0.2 },
      { id: 'r2-plant-2', category: 'plant', pos: [2.9, 0, 0.5], rotY: 1.8 },
      { id: 'r2-shoe-1', category: 'shoe', pos: [0.9, 0, 2.85], rotY: 0.9 },
      { id: 'r2-shoe-2', category: 'shoe', pos: [2.8, 0, 2.55], rotY: -0.5 },
    ],
  },

  // ─── ROOM 3: GRAND MANSION HALL ───────────────────────────────────────────
  {
    index: 2,
    id: 'grand-hall',
    name: 'Grand Mansion Hall',
    subtitle: 'Grand Finale — Master all 8 household skills with Pip in the royal hall!',
    sizeLabel: 'Grand Hall',
    isTutorial: false,
    width: 14.8,
    depth: 11.4,
    wallHeight: 4.4,
    cameraTarget: [0, 0.9, 0.2],
    cameraDistance: 16.4,
    cameraPitch: 0.67,
    cameraYaw: 0.44,
    robotStart: [0, 0, -3.1],
    doorX: 0,
    palette: {
      wallUpper: '#f7efe3',
      wallLower: '#6e343c',
      trim: '#e4c47a',
      floorBase: '#7d4d2c',
      floorPlank: '#683e21',
      rugMain: '#8c2d3b',
      rugBorder: '#e8c468',
      ambient: '#fff0dc',
      sun: '#ffe3b3',
      fog: '#261a24',
    },
    zones: [
      {
        id: 'r3-bookshelf',
        category: 'book',
        label: 'Grand Library Shelf',
        style: 'bookshelf',
        pos: [-4.9, 0, -5.05],
        rotY: 0,
        radius: 1.1,
        robotStandOffset: [0, 0, 1.1],
        slots: [
          [-0.45, 0.96, 0.04],
          [0.0, 0.96, 0.04],
          [0.45, 0.96, 0.04],
          [-0.22, 1.54, 0.04],
        ],
      },
      {
        id: 'r3-credenza',
        category: 'teapot',
        label: 'Royal Tea Credenza',
        style: 'tea_credenza',
        pos: [4.8, 0, -5.0],
        rotY: 0,
        radius: 1.25,
        robotStandOffset: [0, 0, 1.2],
        slots: [
          [-0.56, 0.94, 0.04],
          [0.0, 0.94, 0.04],
          [0.56, 0.94, 0.04],
        ],
      },
      {
        id: 'r3-sofa',
        category: 'cushion',
        label: 'Royal Lounge Sofa',
        style: 'sofa',
        pos: [-6.4, 0, -0.5],
        rotY: Math.PI / 2,
        radius: 1.35,
        robotStandOffset: [1.35, 0, 0],
        slots: [
          [-0.65, 0.62, 0.06],
          [0.0, 0.62, 0.06],
          [0.65, 0.62, 0.06],
        ],
      },
      {
        id: 'r3-plant-stand',
        category: 'plant',
        label: 'Conservatory Stand',
        style: 'plant_stand',
        pos: [6.45, 0, -1.0],
        rotY: -Math.PI / 2,
        radius: 1.0,
        robotStandOffset: [-1.1, 0, 0],
        slots: [
          [-0.42, 0.88, 0],
          [0.42, 0.88, 0],
        ],
      },
      {
        id: 'r3-desk',
        category: 'mug',
        label: 'Butler Serving Desk',
        style: 'desk',
        pos: [6.2, 0, 2.3],
        rotY: -Math.PI / 2,
        radius: 1.15,
        robotStandOffset: [-1.2, 0, 0],
        slots: [
          [-0.36, 0.84, 0.08],
          [0.08, 0.84, 0.08],
          [0.42, 0.84, -0.08],
        ],
      },
      {
        id: 'r3-laundry',
        category: 'laundry',
        label: 'Manor Laundry Basket',
        style: 'laundry_basket',
        pos: [-6.35, 0, 3.2],
        rotY: Math.PI / 2,
        radius: 0.9,
        robotStandOffset: [1.0, 0, 0],
        slots: [
          [0, 0.48, 0],
          [0.08, 0.64, 0.04],
          [-0.08, 0.74, -0.04],
        ],
      },
      {
        id: 'r3-shoe-rack',
        category: 'shoe',
        label: 'Grand Entry Shoe Rack',
        style: 'shoe_rack',
        pos: [-2.8, 0, 4.75],
        rotY: Math.PI,
        radius: 1.0,
        robotStandOffset: [0, 0, -1.1],
        slots: [
          [-0.46, 0.34, 0.04],
          [0.02, 0.34, 0.04],
          [0.48, 0.34, 0.04],
        ],
      },
      {
        id: 'r3-wastebin',
        category: 'paper',
        label: 'Gilded Waste Bin',
        style: 'wastebin',
        pos: [3.2, 0, 4.75],
        rotY: Math.PI,
        radius: 0.78,
        robotStandOffset: [0, 0, -0.9],
        slots: [
          [0, 0.34, 0],
          [0.07, 0.44, -0.04],
          [-0.06, 0.50, 0.05],
        ],
      },
    ],
    items: [
      // Brand-new Room 3 Teapots!
      { id: 'r3-teapot-1', category: 'teapot', pos: [1.8, 0, -2.1], rotY: 0.4 },
      { id: 'r3-teapot-2', category: 'teapot', pos: [-1.4, 0, 1.2], rotY: -0.8, tintHex: '#d8e8ff' },
      { id: 'r3-teapot-3', category: 'teapot', pos: [3.6, 0, 0.6], rotY: 1.5 },
      // Multi-category mansion clutter
      { id: 'r3-book-1', category: 'book', pos: [-3.4, 0, -2.4], rotY: 0.25 },
      { id: 'r3-book-2', category: 'book', pos: [-1.2, 0, -2.7], rotY: -1.1, tintHex: '#d7ecd9' },
      { id: 'r3-book-3', category: 'book', pos: [0.5, 0, 2.1], rotY: 0.85 },
      { id: 'r3-mug-1', category: 'mug', pos: [3.4, 0, 2.7], rotY: 0.6 },
      { id: 'r3-mug-2', category: 'mug', pos: [1.1, 0, -0.3], rotY: -0.4 },
      { id: 'r3-cushion-1', category: 'cushion', pos: [-3.8, 0, 0.2], rotY: 0.5 },
      { id: 'r3-cushion-2', category: 'cushion', pos: [-2.4, 0, -0.9], rotY: -0.7, tintHex: '#ffd8d8' },
      { id: 'r3-plant-1', category: 'plant', pos: [4.2, 0, -2.3], rotY: 0.3 },
      { id: 'r3-plant-2', category: 'plant', pos: [4.5, 0, 1.3], rotY: 2.1 },
      { id: 'r3-laundry-1', category: 'laundry', pos: [-4.1, 0, 2.2], rotY: -0.3 },
      { id: 'r3-laundry-2', category: 'laundry', pos: [-1.9, 0, 3.1], rotY: 1.2, tintHex: '#d5e4ff' },
      { id: 'r3-shoe-1', category: 'shoe', pos: [-3.6, 0, 3.6], rotY: 0.7 },
      { id: 'r3-shoe-2', category: 'shoe', pos: [-0.8, 0, 3.8], rotY: -0.6 },
      { id: 'r3-paper-1', category: 'paper', pos: [1.7, 0, 3.5], rotY: 0.2 },
      { id: 'r3-paper-2', category: 'paper', pos: [4.1, 0, 3.7], rotY: 1.7 },
    ],
  },
]
