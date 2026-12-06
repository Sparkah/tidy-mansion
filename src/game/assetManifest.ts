import type { Audio } from '../engine/audio'
import type { Assets } from '../engine/assets'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

/**
 * Registered Manus Storage / CDN addresses synced from assets.lock.json.
 * Partitioned into boot (Title + Room 1 Tutorial), Room 2 (Living Parlor), and Room 3 (Grand Hall)
 * so cold boot waits only for Room 1's dependencies and prefetches later rooms in the background.
 */
export const ASSET_URLS = {
  // Branding & loading screen crest
  favicon: '/manus-storage/public/game/sha256/c7dfbb053c572aabe75a3ee298f77391ec0c2230ebe15e626178a6d864cf5c38.png',

  // Audio (Manus game asset catalog SFX)
  sfx_chime: '/manus-storage/public/game/sha256/ca0dc87eb5918a1f70f099e7f214eb64416aa34335221e2b44f35b93779bef08.wav',
  sfx_success: '/manus-storage/public/game/sha256/fdbd1dd500b16c5f90294c72d427f28b468e1f48b0bbb70c2151b68538f83c63.wav',

  // Boot + Room 1 Tutorial 3D models
  helper_robot: '/manus-storage/public/game/sha256/508065ffe63aa9e53b4b9c41a8c962a8ae1700905e4462fd34f5c75d61338185.glb',
  prop_book: '/manus-storage/public/game/sha256/94c689854bf1f347ad29f64b7bfc9202a7404f38caea7a62cafb4885be9979c2.glb',
  prop_mug: '/manus-storage/public/game/sha256/af8a2b6ae92d19fa9da383cac01b8ec72c425e4df91273344e29938d23165f3b.glb',
  prop_paper: '/manus-storage/public/game/sha256/adc0acfabd18112715048b12b6fb11042d80c96f599556fc725464455906960a.glb',
  prop_laundry: '/manus-storage/public/game/sha256/90ff70b4be6f5b934abd1540ee3bb94a365697feb76de11e06813c72f5cd3d35.glb',

  // Room 2 Living Parlor additional 3D models
  prop_shoe: '/manus-storage/public/game/sha256/19977981d4d4fbfc84b2bab7b9124408ff565c4930216a1aa92ff4faa8f6b64f.glb',
  prop_cushion: '/manus-storage/public/game/sha256/eda3e6284966420b51158758afdea389c0e96045a823a7ed2f85da130c3695c7.glb',
  prop_plant: '/manus-storage/public/game/sha256/898477cd4fa4d9bc0b2e9504941bddc10880a6253204239aa474298d89888b33.glb',

  // Room 3 Grand Mansion Hall additional 3D models
  prop_teapot: '/manus-storage/public/game/sha256/e40acb12fb23cf8fc15cce7eada30de6d516e7c13049e24bd431029ffe601e69.glb',
} as const

export type ModelKey =
  | 'helper_robot'
  | 'prop_book'
  | 'prop_mug'
  | 'prop_paper'
  | 'prop_laundry'
  | 'prop_shoe'
  | 'prop_cushion'
  | 'prop_plant'
  | 'prop_teapot'

export const STAGE_MODELS: Record<number, ModelKey[]> = {
  0: ['helper_robot', 'prop_book', 'prop_mug', 'prop_paper', 'prop_laundry'],
  1: ['prop_shoe', 'prop_cushion', 'prop_plant'],
  2: ['prop_teapot'],
}

export class StagedAssetPool {
  readonly models = new Map<ModelKey, GLTF>()
  private stagePromises = new Map<number, Promise<void>>()

  constructor(
    private readonly assets: Assets,
    private readonly audio: Audio,
  ) {}

  async loadStage(stageIndex: number, onProgress?: (fraction: number) => void): Promise<void> {
    const existing = this.stagePromises.get(stageIndex)
    if (existing) return existing

    const keys = STAGE_MODELS[stageIndex] ?? []
    const totalTasks = keys.length + (stageIndex === 0 ? 2 : 0)
    let done = 0
    const bump = () => {
      done += 1
      onProgress?.(totalTasks > 0 ? done / totalTasks : 1)
    }

    const work = (async () => {
      const jobs: Promise<void>[] = keys.map(async key => {
        const gltf = await this.assets.gltf(ASSET_URLS[key])
        this.models.set(key, gltf)
        bump()
      })
      if (stageIndex === 0) {
        jobs.push(
          this.audio.loadCue('place', ASSET_URLS.sfx_chime).then(bump),
          this.audio.loadCue('teach', ASSET_URLS.sfx_success).then(bump),
        )
      }
      await Promise.all(jobs)
    })()

    this.stagePromises.set(stageIndex, work)
    work.catch(() => this.stagePromises.delete(stageIndex))
    return work
  }

  /** Prefetch later rooms gently with bounded concurrency after boot completes. */
  prefetchLaterRooms(): void {
    void this.loadStage(1)
      .then(() => this.loadStage(2))
      .catch(() => {
        // Entry to that room will retry cleanly with visible loading feedback.
      })
  }
}
