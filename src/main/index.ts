import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron'
import { ZodError } from 'zod'
import type { AppState, Debate, DebateEvent, Result, TribunalApi } from '../shared/types'
import { checkKey, createClient, createVoice, explain, FriendlyError } from './claude'
import { DebateRun } from './engine'
import { caseSchema, idSchema, keySchema, noteSchema, settingsSchema } from './schemas'
import { Store } from './store'

// Only a development build may talk to a stand-in API. The packaged app always uses Anthropic.
const apiUrl = app.isPackaged ? undefined : process.env['TRIBUNAL_API_URL']

let window: BrowserWindow | null = null
let store: Store
const runs = new Map<string, DebateRun>()

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', showWindow)
  app.on('activate', showWindow)
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  void app.whenReady().then(() => {
    store = new Store(app.getPath('userData'))
    store.markInterruptedDebates()
    registerHandlers()
    showWindow()
  })
}

function showWindow(): void {
  if (window) {
    if (window.isMinimized()) window.restore()
    window.focus()
    return
  }
  window = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 900,
    minHeight: 620,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: '#eef1f2',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  window.on('closed', () => {
    window = null
  })
  // The app is a single local page. Nothing in it should navigate or open windows.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  const devServer = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devServer) void window.loadURL(devServer)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))
}

function emit(event: DebateEvent): void {
  window?.webContents.send('debate-event', event)
}

async function readKey(): Promise<string> {
  const encrypted = store.getEncryptedKey()
  if (!encrypted) throw new FriendlyError('Add your Anthropic API key in Settings first.')
  try {
    return (await safeStorage.decryptStringAsync(encrypted)).result
  } catch {
    throw new FriendlyError("Couldn't unlock your saved API key. Allow access to the Keychain, or add the key again in Settings.")
  }
}

async function launch(debate: Debate): Promise<Debate> {
  if (runs.has(debate.id)) throw new FriendlyError('This debate is already running.')
  const voice = createVoice(createClient(await readKey(), apiUrl))
  const run = new DebateRun(debate, { voice, emit, save: (latest) => store.saveDebate(latest) })
  runs.set(debate.id, run)
  void run.run().finally(() => runs.delete(debate.id))
  return structuredClone(debate)
}

function findDebate(id: string): Debate {
  const debate = runs.get(id)?.debate ?? store.getDebate(id)
  if (!debate) throw new FriendlyError("That debate isn't on this Mac any more.")
  return debate
}

type Handlers = {
  [Name in Exclude<keyof TribunalApi, 'onDebateEvent'>]: (
    ...args: unknown[]
  ) => Promise<Awaited<ReturnType<TribunalApi[Name]>> extends Result<infer Value> ? Value : never>
}

function registerHandlers(): void {
  const handlers: Handlers = {
    async getState(): Promise<AppState> {
      return { settings: store.getSettings(), hasKey: store.getEncryptedKey() !== null, debates: store.listDebates() }
    },
    async saveSettings(input) {
      const settings = settingsSchema.parse(input)
      store.saveSettings(settings)
      return settings
    },
    async saveKey(input) {
      const key = keySchema.parse(input)
      await checkKey(createClient(key, apiUrl))
      if (!(await safeStorage.isAsyncEncryptionAvailable())) {
        throw new FriendlyError("The Keychain isn't available, so the key wasn't saved.")
      }
      store.saveEncryptedKey(await safeStorage.encryptStringAsync(key))
      return true
    },
    async removeKey() {
      store.removeKey()
      return true
    },
    async openKeyPage() {
      await shell.openExternal('https://platform.claude.com/settings/keys')
      return true
    },
    async startDebate(input) {
      const { idea, facts } = caseSchema.parse(input)
      return launch({
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        idea,
        facts,
        ...store.getSettings(),
        entries: [],
        verdict: null,
        status: 'running',
        error: null,
        cost: 0
      })
    },
    async getDebate(id) {
      return structuredClone(findDebate(idSchema.parse(id)))
    },
    async addNote(id, text) {
      return runs.get(idSchema.parse(id))?.addNote(noteSchema.parse(text)) ?? false
    },
    async stopDebate(id) {
      runs.get(idSchema.parse(id))?.stop()
      return true
    },
    async resumeDebate(id) {
      return launch(findDebate(idSchema.parse(id)))
    },
    async deleteDebate(input) {
      const id = idSchema.parse(input)
      if (runs.has(id)) throw new FriendlyError('Stop the debate before deleting it.')
      const options: Electron.MessageBoxOptions = {
        type: 'warning',
        message: 'Delete this debate?',
        detail: "It will be removed from this Mac. You can't undo this.",
        buttons: ['Delete', 'Cancel'],
        defaultId: 1,
        cancelId: 1
      }
      const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options)
      if (response !== 0) return false
      store.deleteDebate(id)
      return true
    }
  }

  for (const [name, handler] of Object.entries(handlers)) {
    ipcMain.handle(name, async (_event, ...args: unknown[]): Promise<Result<unknown>> => {
      try {
        return { ok: true, value: await handler(...args) }
      } catch (error) {
        if (error instanceof ZodError) return { ok: false, message: error.issues[0]?.message ?? 'Check what you entered.' }
        return { ok: false, message: explain(error) }
      }
    })
  }
}
