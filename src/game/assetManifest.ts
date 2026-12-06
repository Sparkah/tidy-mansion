import type { Audio } from '../engine/audio'
import type { Assets } from '../engine/assets'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

/**
 * Registered Manus Storage / CDN addresses synced from assets.lock.json.
 * Partitioned into boot (Title + Room 1 Tutorial + Mirelo Audio Pack), Room 2 (Living Parlor),
 * and Room 3 (Grand Hall) so cold boot loads quickly and prefetches later rooms in the background.
 */
export const ASSET_URLS = {
  // Branding & loading screen crest
  favicon: '/manus-storage/public/game/sha256/c7dfbb053c572aabe75a3ee298f77391ec0c2230ebe15e626178a6d864cf5c38.png',

  // Mirelo Studio Custom Cozy Mansion Soundtrack (seamless crossfade loop)
  bgm_cozy_mansion: '/manus-storage/public/game/sha256/88c47037da8bc3a9f66f31eb5d1939d90c41908e334ea32ff93984f6b4a7c05b.mp3',

  // Mirelo Studio Custom Foley & Tactile Pop-It / Bubble Wrap SFX
  sfx_pop_wrap_0: '/manus-storage/public/game/sha256/bed356b917e6f0163866ec849ca1eb8528b3dc07d5e6c7b5eb824fd26592ca0d.mp3',
  sfx_pop_wrap_1: '/manus-storage/public/game/sha256/5197d09da4a27d40147ab7533513cb8a6c008c1b1b6662640a362d54fcf82c43.mp3',
  sfx_pop_wrap_2: '/manus-storage/public/game/sha256/38ba2fc81fb09dc5c5337b913598d743873d0d025011a27d8ff9af3446ee0318.mp3',

  sfx_pop_silicone_0: '/manus-storage/public/game/sha256/9f5d7cbfc38a912223fa22076bbdcd0f292c7872cfef7ce0b5937797beccb431.mp3',
  sfx_pop_silicone_1: '/manus-storage/public/game/sha256/8e34d472cca3478406b4f3c963908db81f9854c980cda97b645d1471e25198b8.mp3',
  sfx_pop_silicone_2: '/manus-storage/public/game/sha256/b5bda245bb1fba0f4ea148146c70af1752ade83e951572111b1f02f9ef0f7efc.mp3',
  sfx_pop_all_done: '/manus-storage/public/game/sha256/4db8934a8ccaabd88d7cb48df02a9091f376bde29f7661f92d6edea7177e0207.mp3',

  sfx_spray_0: '/manus-storage/public/game/sha256/de426f640e95706e574c16967ea72e9d005874052918e7081de23303827c6b37.mp3',
  sfx_spray_1: '/manus-storage/public/game/sha256/90007b19964afa60887a8fd081ba498f6e7fd85fd034c225056e7e961f3f7abe.mp3',

  sfx_scrub_0: '/manus-storage/public/game/sha256/2aa47dffa71d6c72bb56d484b3415e99408cf39b273c06d95f3bd7828d709f19.mp3',
  sfx_scrub_1: '/manus-storage/public/game/sha256/094580764eaaac9fb429e07ff0e7bf457332f01ab3a69570605b3d9dbbdbc4a7.mp3',

  sfx_suck: '/manus-storage/public/game/sha256/312e2b874755aa43516a4a57d996bb0dd73e78155ef5f39d2cb5e6608cee0c9b.mp3',
  sfx_hoover_loop: '/manus-storage/public/game/sha256/d97e25d60f47cdce276c6a75dc153a3a26905969e6bc587f10076686016cf726.wav',
  sfx_trash: '/manus-storage/public/game/sha256/3e8afca4b4ad507a748de5d5d631f6344a1adc28aaeff10eb3a333d7f5ec615a.mp3',
  sfx_clean_chime: '/manus-storage/public/game/sha256/fa29f96259b1dac498d671a2a93dab71c4d2ac67d2e791e21188b319c1b1b47d.mp3',

  sfx_fix_0: '/manus-storage/public/game/sha256/f999edb27b5169414abbb9c5477be6195b73e6a4e696a76755d6e858c52bd771.mp3',
  sfx_fix_1: '/manus-storage/public/game/sha256/d41d7203f1ff3adc43d2604e9adcbc2f3ca4ce7d8d13377a87fb48a6ee177b48.mp3',
  sfx_pickup: '/manus-storage/public/game/sha256/b94ec4b45f20c932562fcf109826b0a91321d1131783bee792d0fea56bf6b1d0.mp3',
  sfx_place: '/manus-storage/public/game/sha256/05f99bdb7865c090866b2b9cd91fcf8c94fd6a64c5588fac8cd24c1f692816fa.mp3',
  sfx_door: '/manus-storage/public/game/sha256/e4321ce87f5ab560915c7c21bca53466f0a020d5da10def25357ec16e46804a4.mp3',
  sfx_sense: '/manus-storage/public/game/sha256/11b85bceac57250dca99b6c64eef588a3277c01d2f0ae2da29928d0f37451c90.mp3',
  sfx_wrong: '/manus-storage/public/game/sha256/44d0c8ae3fbb8e7b2db864a2441d873dd83ea759d24996526fd73618072480b8.mp3',
  sfx_win: '/manus-storage/public/game/sha256/b4d9cef3aecd087053bc235f4aac5296047ab87ebfc23a623e8d5eb7d4e9e71b.mp3',
  sfx_ui_click: '/manus-storage/public/game/sha256/fd449ae3f4908de798ada7c8c6aaa1f9442a0380f58ba5e040e5e964a8a9afbd.mp3',

  // Boot + Room 1 Tutorial 3D models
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
  | 'prop_book'
  | 'prop_mug'
  | 'prop_paper'
  | 'prop_laundry'
  | 'prop_shoe'
  | 'prop_cushion'
  | 'prop_plant'
  | 'prop_teapot'

export const STAGE_MODELS: Record<number, ModelKey[]> = {
  0: ['prop_book', 'prop_mug', 'prop_paper', 'prop_laundry'],
  1: ['prop_shoe', 'prop_cushion', 'prop_plant'],
  2: ['prop_teapot'],
}

export class StagedAssetPool {
  readonly models = new Map<ModelKey, GLTF>()
  private stagePromises = new Map<number, Promise<void>>()
  private mireloLoaded = false

  constructor(
    private readonly assets: Assets,
    private readonly audio: Audio,
  ) {}

  async loadStage(stageIndex: number, onProgress?: (fraction: number) => void): Promise<void> {
    const existing = this.stagePromises.get(stageIndex)
    if (existing) return existing

    const keys = STAGE_MODELS[stageIndex] ?? []
    const audioJobCount = stageIndex === 0 && !this.mireloLoaded ? 19 : 0
    const totalTasks = keys.length + audioJobCount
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

      if (stageIndex === 0 && !this.mireloLoaded) {
        this.mireloLoaded = true
        jobs.push(
          this.audio.loadMusic(ASSET_URLS.bgm_cozy_mansion).then(bump),
          this.audio.loadHooverLoop(ASSET_URLS.sfx_hoover_loop).then(bump),
          this.audio
            .loadCueVariations('popWrap', [ASSET_URLS.sfx_pop_wrap_0, ASSET_URLS.sfx_pop_wrap_1, ASSET_URLS.sfx_pop_wrap_2])
            .then(bump),
          this.audio
            .loadCueVariations('popSilicone', [
              ASSET_URLS.sfx_pop_silicone_0,
              ASSET_URLS.sfx_pop_silicone_1,
              ASSET_URLS.sfx_pop_silicone_2,
            ])
            .then(bump),
          this.audio.loadCue('popAllDone', ASSET_URLS.sfx_pop_all_done).then(bump),
          this.audio.loadCueVariations('spray', [ASSET_URLS.sfx_spray_0, ASSET_URLS.sfx_spray_1]).then(bump),
          this.audio.loadCueVariations('scrub', [ASSET_URLS.sfx_scrub_0, ASSET_URLS.sfx_scrub_1]).then(bump),
          this.audio.loadCue('suck', ASSET_URLS.sfx_suck).then(bump),
          this.audio.loadCue('trash', ASSET_URLS.sfx_trash).then(bump),
          this.audio.loadCue('cleanPop', ASSET_URLS.sfx_clean_chime).then(bump),
          this.audio.loadCueVariations('fix', [ASSET_URLS.sfx_fix_0, ASSET_URLS.sfx_fix_1]).then(bump),
          this.audio.loadCue('pickup', ASSET_URLS.sfx_pickup).then(bump),
          this.audio.loadCue('place', ASSET_URLS.sfx_place).then(bump),
          this.audio.loadCue('teach', ASSET_URLS.sfx_clean_chime).then(bump),
          this.audio.loadCue('door', ASSET_URLS.sfx_door).then(bump),
          this.audio.loadCue('scan', ASSET_URLS.sfx_sense).then(bump),
          this.audio.loadCue('wrong', ASSET_URLS.sfx_wrong).then(bump),
          this.audio.loadCue('win', ASSET_URLS.sfx_win).then(bump),
          this.audio.loadCue('ui', ASSET_URLS.sfx_ui_click).then(bump),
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
