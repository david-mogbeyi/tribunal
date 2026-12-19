import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SETTINGS } from '../shared/defaults'
import type { Debate, DebateSummary, Settings } from '../shared/types'
import { settingsSchema } from './schemas'

/** Plain JSON files in the app's data folder: one for settings, one per debate. */
export class Store {
  private readonly debatesDir: string
  private readonly settingsPath: string
  private readonly keyPath: string

  constructor(root: string) {
    this.debatesDir = join(root, 'debates')
    this.settingsPath = join(root, 'settings.json')
    this.keyPath = join(root, 'api-key.bin')
    mkdirSync(this.debatesDir, { recursive: true })
  }

  getSettings(): Settings {
    const parsed = settingsSchema.safeParse(readJson(this.settingsPath))
    return parsed.success ? parsed.data : structuredClone(DEFAULT_SETTINGS)
  }

  saveSettings(settings: Settings): void {
    writeSafely(this.settingsPath, JSON.stringify(settings, null, 2))
  }

  getEncryptedKey(): Buffer | null {
    return existsSync(this.keyPath) ? readFileSync(this.keyPath) : null
  }

  saveEncryptedKey(key: Buffer): void {
    writeSafely(this.keyPath, key)
  }

  removeKey(): void {
    rmSync(this.keyPath, { force: true })
  }

  listDebates(): DebateSummary[] {
    return readdirSync(this.debatesDir)
      .filter((file) => file.endsWith('.json'))
      .flatMap((file) => {
        const debate = readJson(join(this.debatesDir, file)) as Debate | null
        return debate ? [{ id: debate.id, createdAt: debate.createdAt, idea: debate.idea, status: debate.status }] : []
      })
      .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
  }

  getDebate(id: string): Debate | null {
    return readJson(this.debatePath(id)) as Debate | null
  }

  saveDebate(debate: Debate): void {
    writeSafely(this.debatePath(debate.id), JSON.stringify(debate, null, 2))
  }

  deleteDebate(id: string): void {
    rmSync(this.debatePath(id), { force: true })
  }

  /** A debate still marked as running at launch was cut off when the app quit. */
  markInterruptedDebates(): void {
    for (const { id, status } of this.listDebates()) {
      if (status !== 'running') continue
      const debate = this.getDebate(id)
      if (debate) this.saveDebate({ ...debate, status: 'stopped' })
    }
  }

  private debatePath(id: string): string {
    return join(this.debatesDir, `${id}.json`)
  }
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

/** Writes to a temporary file first, so a crash can't leave a half-written one behind. */
function writeSafely(path: string, data: string | Buffer): void {
  const temporary = `${path}.tmp`
  writeFileSync(temporary, data, { mode: 0o600 })
  renameSync(temporary, path)
}
