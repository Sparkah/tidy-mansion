import { CONFIG, DEFAULT_CONFIG } from './config'

type Mode = 'LIVE' | 'NEXT_ACTION' | 'NEXT_RUN'
type Boundary = 'sense' | 'run'
type Control = {
  id: string
  type: 'number'
  category: string
  label: string
  description: string
  unit: string
  default: number
  min: number
  max: number
  step: number
  applyMode: Mode
  integrity: 'COSMETIC' | 'GAMEPLAY'
}
type Binding = { control: Control; boundary?: Boundary; read(): number; write(value: number): void }

const bindings: Binding[] = []

function number<S extends keyof typeof CONFIG>(
  section: S,
  key: keyof (typeof CONFIG)[S] & string,
  label: string,
  min: number,
  max: number,
  step: number,
  unit: string,
  boundary?: Boundary,
): void {
  const values = CONFIG[section] as Record<string, number>
  const defaults = DEFAULT_CONFIG[section] as Record<string, number>
  const categoryMap: Record<string, string> = {
    player: 'First-Person',
    tools: 'Cleaning Tools',
    camera: 'Camera',
    run: 'Run',
  }
  bindings.push({
    control: Object.freeze({
      id: `${section}.${key}`,
      type: 'number',
      category: categoryMap[section] ?? 'Gameplay',
      label,
      description:
        boundary === 'sense'
          ? 'Applies on the next Dirt Sense scan.'
          : boundary === 'run'
            ? 'Applies when a new game starts.'
            : 'Updates this preview immediately.',
      unit,
      default: defaults[key],
      min,
      max,
      step,
      applyMode: boundary === 'run' ? 'NEXT_RUN' : boundary ? 'NEXT_ACTION' : 'LIVE',
      integrity: section === 'camera' ? 'COSMETIC' : 'GAMEPLAY',
    }),
    boundary,
    read: () => values[key],
    write: value => {
      values[key] = value
    },
  })
}

number('player', 'walkSpeed', 'Walk speed', 2.0, 7.5, 0.1, 'm/s')
number('tools', 'scrubPower', 'Wipes scrub speed', 0.5, 2.5, 0.1, '×')
number('tools', 'hooverPower', 'Hoover suction speed', 0.5, 2.5, 0.1, '×')
number('tools', 'senseDuration', 'Dirt Sense duration', 1.5, 8.0, 0.5, 's', 'sense')
number('camera', 'fov', 'Field of view', 54, 88, 1, '°')
number('run', 'parSeconds', 'Par time budget', 90, 420, 10, 's', 'run')

const byId = new Map(bindings.map(binding => [binding.control.id, binding]))
let requested = Object.fromEntries(bindings.map(({ control }) => [control.id, control.default]))

let unranked = false
const gameplayModified = () =>
  bindings.some(binding => binding.control.integrity === 'GAMEPLAY' && binding.read() !== binding.control.default)

export const tuning = {
  get unranked(): boolean {
    return unranked
  },
  controls: Object.freeze(bindings.map(binding => binding.control)),
  read() {
    return {
      requested: { ...requested },
      active: Object.fromEntries(bindings.map(binding => [binding.control.id, binding.read()])),
    }
  },
  apply(patch: unknown): void {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Invalid patch')
    const entries = Object.entries(patch)
    if (entries.length > bindings.length) throw new Error('Invalid patch')
    for (const [id, value] of entries) {
      const control = byId.get(id)?.control
      if (!control || typeof value !== 'number' || !Number.isFinite(value) || value < control.min || value > control.max) {
        throw new Error('Invalid value')
      }
      const steps = (value - control.min) / control.step
      if (value !== control.default && Math.abs(steps - Math.round(steps)) > 1e-7) throw new Error('Invalid increment')
    }
    const candidate = { ...requested, ...patch } as Record<string, number>
    requested = candidate
    for (const [id, value] of entries) {
      const binding = byId.get(id)!
      if (binding.control.applyMode === 'LIVE') binding.write(value)
    }
    unranked ||= gameplayModified()
  },
  activate(boundary: Boundary): void {
    for (const binding of bindings) if (binding.boundary === boundary) binding.write(requested[binding.control.id])
    unranked = boundary === 'run' ? gameplayModified() : unranked || gameplayModified()
  },
}
