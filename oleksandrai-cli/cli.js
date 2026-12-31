#!/usr/bin/env node
import fs from 'fs'
import path from 'path'
import os from 'os'
import readline from 'readline'
import { exec, spawn } from 'child_process'
import { promisify } from 'util'
import { fileURLToPath } from 'url'
import { createHash, randomUUID } from 'crypto'

const execAsync = promisify(exec)

const CLI_VERSION = '1.8.0'
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000
const APP_DIR = path.join(os.homedir(), '.oleksandrai-cli')
const CONFIG_PATH = path.join(APP_DIR, 'config.json')
const DEFAULT_GITHUB_REPO = 'hisensetelevizor647-art/oleksandrai-cli'
const DEFAULT_GITHUB_BRANCH = 'main'
const DEFAULT_UPDATE_MANIFEST_URL =
  'https://oleksandraicli.netlify.app/update/manifest.json'
const DEFAULT_BUNDLED_GROQ_API_KEY = ''
const DEFAULT_BUNDLED_OPENROUTER_API_KEY = ''
const DEFAULT_BUNDLED_GEMINI_API_KEY = ''

const DEFAULT_ENDPOINT =
  process.env.OPENROUTER_ENDPOINT ||
  'https://openrouter.ai/api/v1/chat/completions'
const DEFAULT_SYSTEM_PROMPT = [
  'You are OleksandrAi, running in the terminal.',
  'You were created by OleksandrCorp.',
  'Always identify yourself as OleksandrAi when asked who you are.',
  'When user asks to run terminal actions, output executable blocks in this format:',
  'OA_TERMINAL',
  'name: short_name',
  'run: true',
  'cmd: <single command line>',
  'OA_END'
].join(' ')

const MODEL_PRESETS = {
  ultra: {
    label: 'OleksandrAi 4.0 Ultra',
    model: process.env.OLEKSANDRAI_MODEL_40_ULTRA || 'gemini-helium',
    provider: 'gemini',
    temperature: 0.7,
    maxTokens: 8192,
    thinkingLevel: 'medium', // 'low' | 'medium' | 'high'
    agent: 'antigravity-preview-05-2026'
  },
  pro: {
    label: 'OleksandrAi 4.0 Pro',
    model:
      process.env.OLEKSANDRAI_MODEL_40_PRO ||
      'recursive/flint-v1.1:free',
    provider: 'openrouter',
    temperature: 0.7,
    maxTokens: 8192
  },
  fast: {
    label: 'OleksandrAi 4.0 Fast',
    model:
      process.env.OLEKSANDRAI_MODEL_40_FAST ||
      'prime-intellect/intellect-4:free',
    provider: 'openrouter',
    temperature: 0.6,
    maxTokens: 4096
  }
}

const DEFAULT_CONFIG = {
  installationId: '',
  autoUpdate: true,
  updateChannel: 'stable',
  updateSource: 'github',
  githubRepo: DEFAULT_GITHUB_REPO,
  githubBranch: DEFAULT_GITHUB_BRANCH,
  updateManifestUrl: DEFAULT_UPDATE_MANIFEST_URL,
  lastUpdateCheckAt: 0,
  lastInstalledVersion: CLI_VERSION,
  authVerified: false,
  requestCountWithoutLogin: 0,
  userApiKeys: {
    openrouter: '',
    groq: '',
    openai: '',
    anthropic: '',
    gemini: ''
  },
  runtime: {
    baseUrl: '',
    apiKey: '',
    model: ''
  },
  tasks: [],
  terminals: [],
  skills: [],
  activeSkills: [],
  plugins: [],
  marketplaces: [],
  memoryNotes: [],
  preferences: {
    theme: 'default',
    outputStyle: 'default',
    vimMode: false,
    voiceMode: false
  }
}

const ORIGINAL_COMPAT_COMMANDS = new Set([
  'summary', 'memory', 'usage', 'stats', 'config', 'theme', 'output-style',
  'statusline', 'session', 'compact', 'fast', 'permissions', 'plan', 'review',
  'rename', 'resume', 'share', 'tag', 'voice', 'vim', 'privacy-settings',
  'release-notes', 'reload-plugins', 'upgrade', 'feedback', 'hooks', 'ide',
  'mcp', 'onboarding', 'sandbox-toggle', 'security-review', 'teleport',
  'passes', 'ctx_viz', 'effort'
])

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m'
}

function color(text, c) {
  return `${c}${text}${ANSI.reset}`
}

function setTerminalTitle(title) {
  try {
    process.title = title
  } catch {
    // ignore
  }
  try {
    process.stdout.write(`\x1b]0;${title}\x07`)
  } catch {
    // ignore
  }
}

function parseEnvFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return {}
  const out = {}
  const raw = fs.readFileSync(filePath, 'utf8')
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const idx = t.indexOf('=')
    if (idx <= 0) continue
    const k = t.slice(0, idx).trim()
    const v = t.slice(idx + 1).trim()
    out[k] = v
  }
  return out
}

function resolveEnv() {
  const __filename = fileURLToPath(import.meta.url)
  const __dirname = path.dirname(__filename)
  const localEnv = parseEnvFile(path.join(__dirname, '.env'))
  const authEnv = parseEnvFile(path.join(__dirname, '..', 'oleksandrai-auth', '.env'))
  const cwdEnv = parseEnvFile(path.join(process.cwd(), '.env'))
  return { ...authEnv, ...localEnv, ...cwdEnv, ...process.env }
}

function splitArgs(input) {
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g
  const out = []
  let m
  while ((m = re.exec(input)) !== null) {
    out.push(m[1] ?? m[2] ?? m[3])
  }
  return out
}

function usage() {
  console.log('/help                               list commands')
  console.log('/models                             list model labels')
  console.log('/model ultra|pro|fast              switch model (1: Ultra, 2: Pro, 3: Fast)')
  console.log('/thinking low|medium|high|off       set reasoning effort for 4.0 Ultra (Gemini)')
  console.log('/runtime show                       show custom runtime')
  console.log('/runtime set <url> <key> <model>    set custom endpoint/key/model')
  console.log('/runtime clear                      clear custom endpoint/key/model')
  console.log('/gateway show|set|clear             gateway alias for runtime')
  console.log('/skills list|add|rm|use|clear       manage local skills')
  console.log('/plugins list|install|enable|disable|uninstall|marketplace manage plugins')
  console.log('/memory list|add|clear               notes memory')
  console.log('/summary                             summarize recent dialog')
  console.log('/usage | /stats                      session usage stats')
  console.log('/config show|set                     config values')
  console.log('/theme <name>                        set theme flag')
  console.log('/session save|load|new               session snapshots')
  console.log('/compact [n]                         trim local history')
  console.log('/fast                                switch to fast model')
  console.log('/pro                                 switch to pro model')
  console.log('/ultra                               switch to ultra model')
  console.log('/permissions show                    runtime permissions info')
  console.log('/vim on|off                          vim mode flag')
  console.log('/voice on|off                        voice mode flag')
  console.log('/env list|get|set|unset             manage local runtime env')
  console.log('/diff <fileA> <fileB>               compare two files')
  console.log('/history [count]                    show recent prompts')
  console.log('/export <file>                      export session history')
  console.log('/tasks list|add|done|clear          task list manager')
  console.log('/terminal list|add|run|rm           custom terminal profiles')
  console.log('/context                            show current context')
  console.log('/doctor                             quick diagnostics')
  console.log('/version                            print CLI version')
  console.log('/status                             session status')
  console.log('/auth ok                            mark login as completed')
  console.log('/auth logout                        clear login state')
  console.log('/apikey list                        show configured API keys (masked)')
  console.log('/apikey set <provider> <key>        set API key in local config')
  console.log('/apikey clear <provider>            clear API key')
  console.log('/system <text>                      set system prompt')
  console.log('/system reset                       reset system prompt')
  console.log('/pc <command>                       run command on PC')
  console.log('/web                                open local web chat interface')
  console.log('/open <path|url>                    open file/folder/url')
  console.log('/ls [path]                          list files/folders')
  console.log('/tree [path]                        recursive tree view')
  console.log('/read <file>                        read file')
  console.log('/find <name>                        find file/folder by name')
  console.log('/new <file> [text]                  create file')
  console.log('/touch <file>                       create empty file (any extension)')
  console.log('/write <file> <text>                overwrite file')
  console.log('/append <file> <text>               append file')
  console.log('/replace <file> <from> => <to>      edit file text')
  console.log('/cp <src> <dst>                     copy file')
  console.log('/mv <src> <dst>                     move/rename file')
  console.log('/rm <file>                          delete file')
  console.log('/mkdir <dir>                        create folder')
  console.log('/pwd                                print current directory')
  console.log('/where                              alias for /pwd')
  console.log('/cd <path>                          change directory')
  console.log('/clear                              clear screen')
  console.log('/update [status|repo <owner/repo> [branch]|git|rollback] GitHub/git update manager')
  console.log('/login [google|email] [signin|register] open login page')
  console.log('/exit                               quit')
}

function renderPanel(current) {
  const now = new Date().toLocaleString()
  const line = color('========================================================', ANSI.gray)
  console.log(line)
  console.log(`${color(' OLEKSANDRAI CLI TERMINAL AGENT', ANSI.bold)}`)
  console.log(`${color('               ▐▛███▜▌', ANSI.green)}`)
  console.log(`${color('               ▝▜█████▛▘', ANSI.green)}`)
  console.log(`${color('                 ▘▘ ▝▝', ANSI.green)}`)
  console.log(color('--------------------------------------------------------', ANSI.gray))
  console.log(`${color(' Model:   ', ANSI.gray)}${MODEL_PRESETS[current].label}`)
  if (MODEL_PRESETS[current].thinkingLevel) {
    console.log(`${color(' Thinking:', ANSI.gray)}${MODEL_PRESETS[current].thinkingLevel}`)
  }
  console.log(`${color(' Version: ', ANSI.gray)}${CLI_VERSION}`)
  console.log(`${color(' Time:    ', ANSI.gray)}${now}`)
  console.log(line)
}

function normalizeModelChoice(input) {
  const v = String(input || '').trim().toLowerCase()
  if (v === '1' || v === 'ultra' || v === '4.0-ultra' || v === 'think' || v === '3.0-think') return 'ultra'
  if (v === '2' || v === 'pro' || v === '4.0-pro' || v === '3.0-pro') return 'pro'
  if (v === '3' || v === 'fast' || v === '4.0-fast' || v === '3.0-fast') return 'fast'
  return null
}

function applyPrompt(rl, current) {
  const short = current === 'ultra' ? 'ULTRA' : current === 'pro' ? 'PRO' : 'FAST'
  rl.setPrompt(`OA[${short}] >> `)
  rl.oaModeShort = short
}

function startThinkingAnimation(label = 'thinking') {
  const frames = ['|', '/', '-', '\\']
  let i = 0
  process.stdout.write('\n')
  const id = setInterval(() => {
    const frame = frames[i % frames.length]
    process.stdout.write(`\r[${frame}] ${label}...`)
    i += 1
  }, 90)
  return () => {
    clearInterval(id)
    process.stdout.write('\r' + ' '.repeat(60) + '\r')
  }
}

function ensureAppConfig() {
  fs.mkdirSync(APP_DIR, { recursive: true })
  if (!fs.existsSync(CONFIG_PATH)) {
    const cfg = { ...DEFAULT_CONFIG, installationId: randomUUID() }
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8')
    return cfg
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
    const cfg = { ...DEFAULT_CONFIG, ...parsed }
    if (!cfg.installationId) cfg.installationId = randomUUID()
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8')
    return cfg
  } catch {
    const cfg = { ...DEFAULT_CONFIG, installationId: randomUUID() }
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8')
    return cfg
  }
}

function saveAppConfig(cfg) {
  fs.mkdirSync(APP_DIR, { recursive: true })
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8')
}

function compareVersions(a, b) {
  const pa = String(a).split('.').map((x) => Number.parseInt(x, 10) || 0)
  const pb = String(b).split('.').map((x) => Number.parseInt(x, 10) || 0)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i += 1) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1
    if ((pa[i] || 0) < (pb[i] || 0)) return -1
  }
  return 0
}

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

async function fetchJson(url, timeoutMs = 8000, headers = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal, headers })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

async function fetchText(url, timeoutMs = 10000, headers = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal, headers })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.text()
  } finally {
    clearTimeout(timer)
  }
}

function findGitRepoRoot(startDir) {
  let dir = path.resolve(startDir)
  while (true) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) return ''
    dir = parent
  }
}

function buildGitHubHeaders(env) {
  const headers = {
    'User-Agent': 'OleksandrAi-CLI',
    Accept: 'application/vnd.github+json'
  }
  const token = env?.GITHUB_TOKEN || env?.GH_TOKEN || ''
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

async function applyScriptUpdate({ scriptPath, scriptText, expectedSha, latestVersion, config, source }) {
  if (!scriptText || scriptText.length < 100) {
    throw new Error('Invalid update payload.')
  }
  if (expectedSha) {
    const actual = sha256(scriptText)
    if (String(expectedSha).toLowerCase() !== actual) {
      throw new Error('Update hash mismatch.')
    }
  }
  const backupPath = `${scriptPath}.bak`
  const tempPath = `${scriptPath}.new`
  fs.copyFileSync(scriptPath, backupPath)
  fs.writeFileSync(tempPath, scriptText, 'utf8')
  fs.renameSync(tempPath, scriptPath)

  config.lastInstalledVersion = latestVersion
  saveAppConfig(config)
  return { updated: true, latestVersion, source }
}

async function updateViaLocalGit(repoRoot, branch = DEFAULT_GITHUB_BRANCH) {
  await execAsync('git fetch origin', { cwd: repoRoot, timeout: 15000, windowsHide: true })
  const targetRef = branch ? `origin/${branch}` : '@{u}'
  const { stdout: behindOut } = await execAsync(
    `git rev-list --count HEAD..${targetRef}`,
    { cwd: repoRoot, timeout: 10000, windowsHide: true }
  )
  const behindCount = Number.parseInt(String(behindOut || '0').trim(), 10) || 0
  if (behindCount <= 0) {
    return { updated: false, skipped: 'up_to_date', source: 'git' }
  }
  await execAsync('git pull --ff-only', { cwd: repoRoot, timeout: 20000, windowsHide: true })
  const { stdout: commitOut } = await execAsync('git rev-parse --short HEAD', {
    cwd: repoRoot,
    timeout: 5000,
    windowsHide: true
  })
  return {
    updated: true,
    latestVersion: String(commitOut || '').trim() || 'git-latest',
    commit: String(commitOut || '').trim(),
    source: 'git'
  }
}

async function checkAndUpdateFromGitHub({ config, env, scriptPath }) {
  const repo = String(config.githubRepo || env.OLEKSANDRAI_GITHUB_REPO || DEFAULT_GITHUB_REPO).trim()
  const branch = String(config.githubBranch || env.OLEKSANDRAI_GITHUB_BRANCH || DEFAULT_GITHUB_BRANCH).trim() || 'main'
  if (!repo) return { updated: false, skipped: 'no_github_repo' }

  const headers = buildGitHubHeaders(env)

  // Step A: GitHub Releases API
  try {
    const release = await fetchJson(
      `https://api.github.com/repos/${repo}/releases/latest`,
      8000,
      headers
    )
    const tag = String(release?.tag_name || '').trim()
    const latestVersion = tag.replace(/^v/i, '')
    if (latestVersion && compareVersions(latestVersion, CLI_VERSION) > 0) {
      const assets = Array.isArray(release?.assets) ? release.assets : []
      const scriptAsset = assets.find(
        (a) => a.name === 'oleksandrai-cli.js' || a.name === 'cli.js'
      )
      const manifestAsset = assets.find((a) => a.name === 'manifest.json')
      if (scriptAsset?.browser_download_url) {
        let expectedSha = ''
        if (manifestAsset?.browser_download_url) {
          try {
            const m = await fetchJson(manifestAsset.browser_download_url, 8000, headers)
            expectedSha = m?.sha256 || ''
          } catch {
            // optional manifest
          }
        }
        const scriptText = await fetchText(scriptAsset.browser_download_url, 15000, headers)
        return await applyScriptUpdate({
          scriptPath,
          scriptText,
          expectedSha,
          latestVersion,
          config,
          source: 'github-release'
        })
      }
    } else if (latestVersion) {
      return { updated: false, skipped: 'up_to_date', source: 'github-release' }
    }
  } catch {
    // Fallback to raw GitHub manifest below
  }

  // Step B: GitHub Raw fallback
  const manifestCandidates = [
    `https://raw.githubusercontent.com/${repo}/${branch}/oleksandrai-web-launchpad/update/manifest.json`,
    `https://raw.githubusercontent.com/${repo}/${branch}/update/manifest.json`
  ]
  for (const manifestUrl of manifestCandidates) {
    try {
      const manifest = await fetchJson(manifestUrl, 8000, headers)
      const latestVersion = String(manifest?.latestVersion || '').replace(/^v/i, '')
      if (!latestVersion) continue
      if (compareVersions(latestVersion, CLI_VERSION) <= 0) {
        return { updated: false, skipped: 'up_to_date', source: 'github-raw' }
      }
      const scriptCandidates = [
        `https://raw.githubusercontent.com/${repo}/${branch}/oleksandrai-web-launchpad/releases/oleksandrai-cli.js`,
        manifest?.packageUrl,
        `https://raw.githubusercontent.com/${repo}/${branch}/oleksandrai-cli/cli.js`
      ].filter(Boolean)
      for (const pkgUrl of scriptCandidates) {
        try {
          const scriptText = await fetchText(pkgUrl, 15000, headers)
          return await applyScriptUpdate({
            scriptPath,
            scriptText,
            expectedSha: manifest?.sha256 || '',
            latestVersion,
            config,
            source: 'github-raw'
          })
        } catch {
          // try next candidate
        }
      }
    } catch {
      // try next manifest candidate
    }
  }

  return { updated: false, skipped: 'github_no_update', source: 'github' }
}

async function checkAndUpdateCLI({ config, env, scriptPath, force = false }) {
  if (String(env.OA_DISABLE_AUTO_UPDATE || '').toLowerCase() === 'true') {
    return { updated: false, skipped: 'disabled_by_env' }
  }
  if (!force && !config.autoUpdate) return { updated: false, skipped: 'disabled' }

  const now = Date.now()
  if (!force && now - Number(config.lastUpdateCheckAt || 0) < UPDATE_CHECK_INTERVAL_MS) {
    return { updated: false, skipped: 'interval' }
  }

  config.lastUpdateCheckAt = now
  saveAppConfig(config)

  // 1. GitHub repo (Releases API -> raw fallback)
  const githubRepo = String(
    config.githubRepo || env.OLEKSANDRAI_GITHUB_REPO || DEFAULT_GITHUB_REPO
  ).trim()
  if (githubRepo) {
    const ghResult = await checkAndUpdateFromGitHub({ config, env, scriptPath })
    if (ghResult.updated) return ghResult
    if (ghResult.skipped === 'up_to_date') return ghResult
  }

  // 2. Local git repository auto-pull
  const gitRoot = findGitRepoRoot(path.dirname(scriptPath))
  if (gitRoot) {
    try {
      const branch = String(
        config.githubBranch || env.OLEKSANDRAI_GITHUB_BRANCH || DEFAULT_GITHUB_BRANCH
      ).trim()
      return await updateViaLocalGit(gitRoot, branch)
    } catch {
      // fall through to manifest fallback
    }
  }

  // 3. Legacy Netlify manifest fallback
  const manifestUrl = new URL(config.updateManifestUrl || DEFAULT_UPDATE_MANIFEST_URL)
  manifestUrl.searchParams.set('installationId', config.installationId)
  manifestUrl.searchParams.set('channel', config.updateChannel || 'stable')
  manifestUrl.searchParams.set('platform', process.platform)
  manifestUrl.searchParams.set('arch', process.arch)
  manifestUrl.searchParams.set('version', CLI_VERSION)

  const manifest = await fetchJson(manifestUrl.toString())
  const latestVersion = manifest?.latestVersion
  const packageUrl = manifest?.packageUrl
  const expectedSha = manifest?.sha256

  if (!latestVersion || !packageUrl) return { updated: false, skipped: 'manifest_no_update' }
  if (compareVersions(latestVersion, CLI_VERSION) <= 0) {
    return { updated: false, skipped: 'up_to_date', source: 'manifest' }
  }

  const scriptText = await fetchText(packageUrl)
  return await applyScriptUpdate({
    scriptPath,
    scriptText,
    expectedSha,
    latestVersion,
    config,
    source: 'manifest'
  })
}

function restartSelf(scriptPath, args) {
  spawn(process.execPath, [scriptPath, ...args], {
    stdio: 'inherit',
    cwd: process.cwd()
  })
  process.exit(0)
}

function openLoginMethod(method, mode, env) {
  const base =
    env.OLEKSANDRAI_LOGIN_URL || 'https://oleksandraicli.netlify.app/login'
  const url = new URL(base)
  if (method) url.searchParams.set('method', method)
  if (mode) url.searchParams.set('mode', mode)
  const finalUrl = url.toString()
  if (process.platform === 'win32') {
    exec(`start "" "${finalUrl}"`)
  } else if (process.platform === 'darwin') {
    exec(`open "${finalUrl}"`)
  } else {
    exec(`xdg-open "${finalUrl}"`)
  }
  return finalUrl
}

function handleLoginLimit(config, env) {
  if (config.authVerified) return false
  if (Number(config.requestCountWithoutLogin || 0) < 10) return false
  console.log('\nLogin required: free limit (10 requests) reached.')
  console.log('Choose login method:')
  console.log('  /login google signin')
  console.log('  /login email signin')
  console.log('  /login email register')
  try {
    const url = openLoginMethod('', '', env)
    console.log(`Login page opened: ${url}`)
  } catch {
    // ignore browser open failure
  }
  console.log('Then run /auth ok after login.\n')
  return true
}

function maskKey(value) {
  const v = String(value || '')
  if (!v) return '(empty)'
  if (v.length <= 10) return `${v.slice(0, 2)}***${v.slice(-2)}`
  return `${v.slice(0, 4)}...${v.slice(-4)}`
}

function resolveUserPath(currentCwd, p) {
  return path.resolve(currentCwd, p)
}

function readTextFile(filePath) {
  return fs.readFileSync(filePath, 'utf8')
}

function writeTextFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, content, 'utf8')
}

function resolveWritableFilePath(currentCwd, raw, lastPath = '') {
  const input = String(raw || '').trim()
  if (!input && lastPath) return lastPath
  if (!input) throw new Error('File path is required.')
  const hasPathChars =
    input.includes('/') || input.includes('\\') || /^[A-Za-z]:/.test(input)
  if (hasPathChars) return path.resolve(currentCwd, input)

  const direct = path.resolve(currentCwd, input)
  if (fs.existsSync(direct)) return direct

  const exact = walkFind(currentCwd, (name, _full, e) => name.toLowerCase() === input.toLowerCase() && e.isFile(), 1)
  if (exact.length) return exact[0]
  return direct
}

function printLineDiff(oldText, newText) {
  const oldLines = String(oldText || '').split(/\r?\n/)
  const newLines = String(newText || '').split(/\r?\n/)
  if (String(oldText || '') === String(newText || '')) {
    console.log(color('No changes.', ANSI.gray))
    return
  }

  const rows = oldLines.length
  const cols = newLines.length
  const maxCells = rows * cols
  if (maxCells > 40000) {
    console.log(color('- old content replaced', ANSI.red))
    console.log(color('+ new content written', ANSI.green))
    return
  }

  const dp = Array.from({ length: rows + 1 }, () => Array(cols + 1).fill(0))
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      dp[i][j] =
        oldLines[i] === newLines[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }

  const out = []
  let i = 0
  let j = 0
  while (i < rows && j < cols) {
    if (oldLines[i] === newLines[j]) {
      out.push({ type: ' ', line: oldLines[i] })
      i += 1
      j += 1
      continue
    }
    if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: '-', line: oldLines[i] })
      i += 1
    } else {
      out.push({ type: '+', line: newLines[j] })
      j += 1
    }
  }
  while (i < rows) {
    out.push({ type: '-', line: oldLines[i] })
    i += 1
  }
  while (j < cols) {
    out.push({ type: '+', line: newLines[j] })
    j += 1
  }

  console.log(color('--- diff', ANSI.gray))
  for (const row of out) {
    if (row.type === '-') {
      console.log(color(`- ${row.line}`, ANSI.red))
    } else if (row.type === '+') {
      console.log(color(`+ ${row.line}`, ANSI.green))
    }
  }
}

function openPathOrUrl(input, cwd) {
  const raw = String(input || '').trim()
  if (!raw) throw new Error('Path or URL required.')
  const isUrl = /^https?:\/\//i.test(raw)
  const target = isUrl ? raw : path.resolve(cwd, raw)
  const escaped = target.replace(/"/g, '\\"')
  if (process.platform === 'win32') {
    exec(`start "" "${escaped}"`)
  } else if (process.platform === 'darwin') {
    exec(`open "${escaped}"`)
  } else {
    exec(`xdg-open "${escaped}"`)
  }
  return target
}

function printTree(dir, depth = 0, maxDepth = 3) {
  if (depth > maxDepth) return
  let entries = []
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
  for (const e of entries) {
    const prefix = `${'  '.repeat(depth)}${e.isDirectory() ? '[D]' : '[F]'}`
    console.log(`${prefix} ${e.name}`)
    if (e.isDirectory()) {
      printTree(path.join(dir, e.name), depth + 1, maxDepth)
    }
  }
}

function renderTasks(tasks = []) {
  if (!tasks.length) {
    console.log('[no tasks]')
    return
  }
  tasks.forEach((t, idx) => {
    const mark = t.done ? color('x', ANSI.green) : color(' ', ANSI.gray)
    console.log(`${idx + 1}. [${mark}] ${t.text}`)
  })
}

function renderSkills(skills = [], activeSkills = []) {
  if (!skills.length) {
    console.log('[no skills]')
    return
  }
  skills.forEach((s, idx) => {
    const active = activeSkills.includes(s.name) ? ' [active]' : ''
    console.log(`${idx + 1}. ${s.name}${active}`)
  })
}

function renderPlugins(plugins = []) {
  if (!plugins.length) {
    console.log('[no plugins]')
    return
  }
  plugins.forEach((p, idx) => {
    const state = p.enabled ? 'enabled' : 'disabled'
    const source = p.source ? ` @ ${p.source}` : ''
    console.log(`${idx + 1}. ${p.name} (${state})${source}`)
  })
}

function buildWebChatBundle({
  cliVersion,
  modelLabel,
  manifestUrl
}) {
  const configJson = JSON.stringify(
    {
      cliVersion,
      modelLabel,
      manifestUrl
    },
    null,
    2
  )

  const html = `<!doctype html>
<html lang="uk">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>OleksandrAi Web Chat</title>
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
  <div class="app">
    <aside class="sidebar">
      <div class="logo-wrap">OleksandrAi</div>
      <div class="sb-head"><h2>Folders</h2></div>
      <div id="folder-list" class="folder-list"></div>

      <div class="sb-head chats-head"><h2>Chat History</h2></div>
      <div id="chat-list" class="chat-list"></div>
    </aside>

    <main class="main">
      <header class="topbar">
        <div class="brand">OleksandrAi Web Console</div>
        <button id="version-pill" class="version-pill">v${cliVersion}</button>
      </header>

      <section id="messages" class="messages"></section>

      <footer class="prompt-wrap">
        <textarea id="prompt" rows="3" placeholder="Write your prompt..."></textarea>
        <button id="send" class="send-btn">Send</button>
      </footer>
    </main>
  </div>

  <script id="oa-config" type="application/json">${configJson}</script>
  <script type="module" src="./app.js"></script>
</body>
</html>
`

  const css = `:root {
  --bg: #ffffff;
  --panel: #ffffff;
  --line: #e5e7eb;
  --text: #0f172a;
  --muted: #6b7280;
  --brand: #0f172a;
  --accent: #000000;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: "Segoe UI", Inter, system-ui, sans-serif;
}
.app {
  height: 100vh;
  display: grid;
  grid-template-columns: 280px 1fr;
}
.sidebar {
  border-right: 1px solid var(--line);
  background: var(--panel);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 0 8px rgba(0,0,0,0.05);
}
.logo-wrap {
  height: 58px;
  display: flex;
  align-items: center;
  padding: 0 14px;
  border-bottom: 1px solid var(--line);
  font-weight: 800;
  letter-spacing: .02em;
}
.sb-head {
  padding: 12px 14px 8px;
}
.sb-head h2 {
  margin: 0;
  font-size: 13px;
  letter-spacing: .02em;
  text-transform: uppercase;
  color: var(--muted);
}
.folder-list, .chat-list {
  padding: 6px 10px 12px;
  overflow: auto;
}
.folder-item, .chat-item {
  width: 100%;
  border: 1px solid transparent;
  background: transparent;
  text-align: left;
  border-radius: 10px;
  padding: 8px 10px;
  cursor: pointer;
}
.folder-item.active, .chat-item.active {
  border-color: #cbd5e1;
  background: #f8fafc;
}
.chat-item-title {
  font-weight: 600;
  font-size: 13px;
}
.chat-item-meta {
  font-size: 11px;
  color: var(--muted);
}
.main {
  display: grid;
  grid-template-rows: 58px 1fr auto;
  min-width: 0;
}
.topbar {
  border-bottom: 1px solid var(--line);
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--panel);
  padding: 0 16px;
}
.brand { font-weight: 700; color: var(--brand); }
.version-pill {
  border: 1px solid var(--line);
  background: #fff;
  border-radius: 999px;
  padding: 6px 12px;
  font-size: 12px;
  cursor: pointer;
}
.messages {
  overflow: auto;
  padding: 18px 20px;
  display: grid;
  gap: 12px;
}
.msg {
  max-width: min(820px, 92%);
  padding: 12px 14px;
  border-radius: 12px;
  white-space: pre-wrap;
  word-break: break-word;
}
.msg.user {
  margin-left: auto;
  background: #000;
  color: #fff;
  border: 1px solid #000;
}
.msg.assistant {
  background: #fff;
  border: 1px solid var(--line);
}
.prompt-wrap {
  border-top: 1px solid var(--line);
  background: var(--panel);
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 10px;
  padding: 12px;
}
#prompt {
  width: 100%;
  resize: none;
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 10px 12px;
  font: inherit;
}
.send-btn {
  min-width: 100px;
  border: none;
  border-radius: 12px;
  background: var(--accent);
  color: #fff;
  font-weight: 600;
  cursor: pointer;
  padding: 0 16px;
}
@media (max-width: 980px) {
  .app { grid-template-columns: 1fr; }
  .sidebar { display: none; }
}
`

  const js = `const cfg = JSON.parse(document.getElementById('oa-config').textContent || '{}')
const STORE_KEY = 'oa_web_chat_state_v1'

const folderListEl = document.getElementById('folder-list')
const chatListEl = document.getElementById('chat-list')
const messagesEl = document.getElementById('messages')
const promptEl = document.getElementById('prompt')
const sendEl = document.getElementById('send')
const versionEl = document.getElementById('version-pill')

const state = loadState()
renderAll()

versionEl.addEventListener('click', async () => {
  const base = 'v' + (cfg.cliVersion || '0.0.0')
  if (!cfg.manifestUrl) {
    versionEl.textContent = base
    return
  }
  try {
    const res = await fetch(cfg.manifestUrl, { cache: 'no-store' })
    const data = await res.json()
    versionEl.textContent = base + ' • latest ' + (data.latestVersion || '?')
  } catch {
    versionEl.textContent = base + ' • latest ?'
  }
})

sendEl.addEventListener('click', sendPrompt)
promptEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    sendPrompt()
  }
})

async function sendPrompt() {
  const text = promptEl.value.trim()
  if (!text) return
  const chat = getOrCreateActiveChat()
  chat.messages.push({ role: 'user', content: text, ts: Date.now() })
  chat.updatedAt = Date.now()
  if (!chat.title || chat.title === 'New chat') chat.title = text.slice(0, 40)
  promptEl.value = ''
  saveState()
  renderAll()

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messages: [
          ...chat.messages.map(m => ({ role: m.role, content: m.content }))
        ],
        systemPrompt: cfg.systemPrompt || 'You are OleksandrAi.'
      })
    })
    const data = await res.json()
    const out = data?.content || data?.error || 'No response'
    chat.messages.push({ role: 'assistant', content: String(out), ts: Date.now() })
  } catch (err) {
    chat.messages.push({ role: 'assistant', content: 'Error: ' + err.message, ts: Date.now() })
  }
  chat.updatedAt = Date.now()
  saveState()
  renderAll()
}

function getOrCreateActiveChat() {
  let chat = state.chats.find(c => c.id === state.activeChatId)
  if (chat) return chat
  const id = uid()
  const folderId = state.activeFolderId || state.folders[0].id
  chat = { id, folderId, title: 'New chat', updatedAt: Date.now(), messages: [] }
  state.chats.push(chat)
  state.activeChatId = id
  if (!state.activeFolderId) state.activeFolderId = folderId
  return chat
}

function renderAll() {
  renderFolders()
  renderChats()
  renderMessages(state.chats.find(c => c.id === state.activeChatId))
}

function renderFolders() {
  folderListEl.innerHTML = ''
  for (const f of state.folders) {
    const btn = document.createElement('button')
    btn.className = 'folder-item' + (state.activeFolderId === f.id ? ' active' : '')
    btn.textContent = f.name
    btn.onclick = () => {
      state.activeFolderId = f.id
      const firstChat = state.chats.find(c => c.folderId === f.id)
      state.activeChatId = firstChat ? firstChat.id : ''
      saveState()
      renderAll()
    }
    folderListEl.appendChild(btn)
  }
}

function renderChats() {
  chatListEl.innerHTML = ''
  const items = state.chats
    .filter(c => c.folderId === state.activeFolderId)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
  for (const c of items) {
    const btn = document.createElement('button')
    btn.className = 'chat-item' + (state.activeChatId === c.id ? ' active' : '')
    const title = document.createElement('div')
    title.className = 'chat-item-title'
    title.textContent = c.title || 'Chat'
    const meta = document.createElement('div')
    meta.className = 'chat-item-meta'
    meta.textContent = new Date(c.updatedAt || Date.now()).toLocaleString()
    btn.appendChild(title)
    btn.appendChild(meta)
    btn.onclick = () => {
      state.activeChatId = c.id
      saveState()
      renderMessages(c)
      renderChats()
    }
    chatListEl.appendChild(btn)
  }
}

function renderMessages(chat) {
  messagesEl.innerHTML = ''
  if (!chat) {
    messagesEl.innerHTML = '<div class="msg assistant">No chat selected. Start typing to create one.</div>'
    return
  }
  for (const m of chat.messages) {
    const el = document.createElement('div')
    el.className = 'msg ' + (m.role === 'user' ? 'user' : 'assistant')
    el.textContent = m.content
    messagesEl.appendChild(el)
  }
  messagesEl.scrollTop = messagesEl.scrollHeight
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && Array.isArray(parsed.folders) && Array.isArray(parsed.chats)) return parsed
    }
  } catch {}
  const folderId = uid()
  return {
    folders: [{ id: folderId, name: 'Main' }],
    chats: [],
    activeFolderId: folderId,
    activeChatId: ''
  }
}

function saveState() {
  localStorage.setItem(STORE_KEY, JSON.stringify(state))
}

function uid() {
  return Math.random().toString(36).slice(2, 10)
}
`

  return { html, css, js }
}

function buildWebChatServerScript() {
  return `import http from 'http'
import fs from 'fs'
import path from 'path'

const PORT = Number(process.env.OA_WEB_PORT || 39177)
const ROOT = process.cwd()

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'server-config.json'), 'utf8'))
  } catch {
    return {}
  }
}

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type })
  res.end(body)
}

function serveStatic(req, res) {
  const safe = req.url === '/' ? '/index.html' : req.url
  const file = path.join(ROOT, safe.replace(/^\\//, ''))
  if (!file.startsWith(ROOT)) return send(res, 403, 'forbidden', 'text/plain; charset=utf-8')
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, 'not found', 'text/plain; charset=utf-8')
  const ext = path.extname(file).toLowerCase()
  const type = ext === '.html' ? 'text/html; charset=utf-8'
    : ext === '.css' ? 'text/css; charset=utf-8'
    : ext === '.js' ? 'application/javascript; charset=utf-8'
    : 'application/octet-stream'
  send(res, 200, fs.readFileSync(file), type)
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    return send(res, 200, JSON.stringify({ ok: true }))
  }
  if (req.method === 'POST' && req.url === '/api/chat') {
    let raw = ''
    req.on('data', c => { raw += c })
    req.on('end', async () => {
      try {
        const body = raw ? JSON.parse(raw) : {}
        const cfg = readConfig()
        if (!cfg.endpoint || !cfg.apiKey || !cfg.model) {
          return send(res, 400, JSON.stringify({ error: 'Gateway not configured. Use /gateway set in terminal.' }))
        }
        const payload = {
          model: cfg.model,
          messages: [
            { role: 'system', content: body.systemPrompt || cfg.systemPrompt || 'You are OleksandrAi.' },
            ...(Array.isArray(body.messages) ? body.messages : [])
          ],
          temperature: 0.7,
          max_tokens: 4096
        }
        const r = await fetch(cfg.endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + cfg.apiKey
          },
          body: JSON.stringify(payload)
        })
        const data = await r.json()
        const content = data?.choices?.[0]?.message?.content || data?.error?.message || 'No response'
        return send(res, 200, JSON.stringify({ content: String(content) }))
      } catch (err) {
        return send(res, 500, JSON.stringify({ error: err.message || 'server error' }))
      }
    })
    return
  }
  return serveStatic(req, res)
})

server.listen(PORT, '127.0.0.1', () => {
  process.stdout.write('OA_WEB_SERVER ' + PORT + '\\n')
})
`
}

function ensureWebChatFiles({
  config,
  cliVersion,
  endpoint,
  apiKey,
  model,
  modelLabel,
  systemPrompt,
  manifestUrl
}) {
  const dir = path.join(APP_DIR, 'web-chat')
  fs.mkdirSync(dir, { recursive: true })
  const bundle = buildWebChatBundle({
    cliVersion,
    modelLabel,
    manifestUrl
  })
  writeTextFile(path.join(dir, 'index.html'), bundle.html)
  writeTextFile(path.join(dir, 'styles.css'), bundle.css)
  writeTextFile(path.join(dir, 'app.js'), bundle.js)
  writeTextFile(
    path.join(dir, 'server-config.json'),
    JSON.stringify({ endpoint, apiKey, model, systemPrompt }, null, 2)
  )
  writeTextFile(path.join(dir, 'server.mjs'), buildWebChatServerScript())
  return dir
}

function startWebChatServer(webDir, port = 39177) {
  try {
    spawn(process.execPath, ['server.mjs'], {
      cwd: webDir,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: { ...process.env, OA_WEB_PORT: String(port) }
    }).unref()
  } catch {
    // ignore start errors; maybe already running
  }
  return `http://127.0.0.1:${port}/`
}

function parseTerminalPlans(text) {
  const plans = []
  const re = /OA_TERMINAL\s*([\s\S]*?)\s*OA_END/gi
  let m
  while ((m = re.exec(String(text || ''))) !== null) {
    const block = m[1]
    const name =
      (
        block.match(/(?:^|\s)name:\s*(.+?)(?=\s+(?:run|cmd):|$)/i)?.[1] ||
        block.match(/^\s*name:\s*(.+)$/im)?.[1] ||
        'auto'
      ).trim()
    const runRaw =
      (
        block.match(/(?:^|\s)run:\s*(.+?)(?=\s+(?:name|cmd):|$)/i)?.[1] ||
        block.match(/^\s*run:\s*(.+)$/im)?.[1] ||
        'true'
      ).trim().toLowerCase()
    const cmd =
      (
        block.match(/(?:^|\s)cmd:\s*(.+?)(?=\s+(?:name|run):|$)/i)?.[1] ||
        block.match(/^\s*cmd:\s*(.+)$/im)?.[1] ||
        ''
      ).trim()
    if (!cmd) continue
    plans.push({
      name,
      run: runRaw === 'true' || runRaw === '1' || runRaw === 'yes',
      cmd
    })
  }
  return plans
}

async function applyTerminalPlans(plans, config, currentCwd) {
  config.terminals = Array.isArray(config.terminals) ? config.terminals : []
  const results = []
  for (const p of plans) {
    const normalizedCmd = String(p.cmd || '').replace(/~\//g, `${os.homedir()}/`)
    const existing = config.terminals.find((t) => t.name.toLowerCase() === p.name.toLowerCase())
    if (existing) existing.command = normalizedCmd
    else config.terminals.push({ name: p.name, command: normalizedCmd })
    results.push(`terminal profile saved: ${p.name}`)

    if (p.run) {
      try {
        const { stdout, stderr } = await execAsync(normalizedCmd, {
          cwd: currentCwd,
          timeout: 120000,
          windowsHide: true
        })
        const out = [stdout, stderr].filter(Boolean).join('\n').trim() || '[no output]'
        results.push(`run ${p.name}:\n${out}`)
      } catch (err) {
        const out =
          [err.stdout, err.stderr, err.message].filter(Boolean).join('\n').trim() ||
          'command failed'
        results.push(`run ${p.name} error:\n${out}`)
      }
    }
  }
  return results
}

function renderTerminals(items = []) {
  if (!items.length) {
    console.log('[no terminal profiles]')
    return
  }
  items.forEach((t, idx) => {
    console.log(`${idx + 1}. ${t.name} -> ${t.command}`)
  })
}

function walkFind(dir, matcher, limit = 30, out = []) {
  if (out.length >= limit) return out
  let entries = []
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const e of entries) {
    if (out.length >= limit) break
    const full = path.join(dir, e.name)
    if (matcher(e.name, full, e)) out.push(full)
    if (e.isDirectory() && !e.name.startsWith('.')) {
      walkFind(full, matcher, limit, out)
    }
  }
  return out
}

function getSearchRoots(currentCwd) {
  const roots = new Set()
  roots.add(path.resolve(currentCwd))
  roots.add(os.homedir())
  for (const name of ['Desktop', 'Documents', 'Downloads']) {
    roots.add(path.join(os.homedir(), name))
  }
  // Also try drive root on Windows, helps with non-home work folders.
  const parsed = path.parse(path.resolve(currentCwd))
  if (parsed?.root) roots.add(parsed.root)
  return Array.from(roots).filter((p) => {
    try {
      return fs.existsSync(p) && fs.statSync(p).isDirectory()
    } catch {
      return false
    }
  })
}

function resolveDirectoryByNaturalHint(currentCwd, hint) {
  const h = String(hint || '').trim().replace(/^["'`]|["'`]$/g, '')
  if (!h) return ''
  const hasPathSyntax = h.includes('/') || h.includes('\\') || /^[A-Za-z]:/.test(h) || h.startsWith('~')
  if (hasPathSyntax) {
    const p = h.startsWith('~/') ? path.join(os.homedir(), h.slice(2)) : path.resolve(currentCwd, h)
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) return p
  }

  const roots = getSearchRoots(currentCwd)
  for (const root of roots) {
    const exact = walkFind(
      root,
      (name, _full, e) => e.isDirectory() && name.toLowerCase() === h.toLowerCase(),
      1
    )
    if (exact.length) return exact[0]
  }

  for (const root of roots) {
    const contains = walkFind(
      root,
      (name, _full, e) => e.isDirectory() && name.toLowerCase().includes(h.toLowerCase()),
      3
    )
    if (contains.length === 1) return contains[0]
  }
  return ''
}

function resolveExistingPathSmart(currentCwd, raw, expect = 'file', lastPath = '') {
  const input = String(raw || '').trim()
  if (!input && lastPath && fs.existsSync(lastPath)) return lastPath
  if (!input) throw new Error('Path is required.')

  const hasPathChars =
    input.includes('/') || input.includes('\\') || /^[A-Za-z]:/.test(input)
  if (hasPathChars) {
    const p = path.resolve(currentCwd, input)
    if (!fs.existsSync(p)) throw new Error(`Not found: ${input}`)
    if (expect === 'file' && !fs.statSync(p).isFile()) throw new Error('Target is not a file.')
    if (expect === 'dir' && !fs.statSync(p).isDirectory()) throw new Error('Target is not a directory.')
    return p
  }

  const direct = path.resolve(currentCwd, input)
  if (fs.existsSync(direct)) {
    if (expect === 'file' && !fs.statSync(direct).isFile()) throw new Error('Target is not a file.')
    if (expect === 'dir' && !fs.statSync(direct).isDirectory()) throw new Error('Target is not a directory.')
    return direct
  }

  const exact = walkFind(
    currentCwd,
    (name, _full, e) =>
      name.toLowerCase() === input.toLowerCase() &&
      (expect === 'file' ? e.isFile() : expect === 'dir' ? e.isDirectory() : true),
    1
  )
  if (exact.length) return exact[0]

  const contains = walkFind(
    currentCwd,
    (name, _full, e) =>
      name.toLowerCase().includes(input.toLowerCase()) &&
      (expect === 'file' ? e.isFile() : expect === 'dir' ? e.isDirectory() : true),
    5
  )
  if (contains.length === 1) return contains[0]
  if (contains.length > 1) {
    throw new Error(`Multiple matches:\n${contains.map((p) => `- ${p}`).join('\n')}`)
  }
  throw new Error(`Not found by name: ${input}`)
}

function resolveNaturalTargetPath(rawTarget, currentCwd, fullText = '') {
  const cleaned = String(rawTarget || '')
    .trim()
    .replace(/^["'`]|["'`]$/g, '')
    .replace(/^(?:\u0444\u0430\u0439\u043b|file)\s+/i, '')
    .trim()

  const combined = `${cleaned} ${fullText}`.toLowerCase()
  const hasPathSyntax = /[\\/]|^[a-z]:|^~/.test(cleaned)
  const wantsDownloads = /downloads?|\u0437\u0430\u0432\u0430\u043d\u0442\u0430\u0436|\u0437\u0430\u0433\u0440\u0443\u0437\u043a/i.test(combined)

  const fileNameMatch = cleaned.match(/([^\s\\/:"*?<>|]+\.[^\s\\/:"*?<>|]+)/)
  let fileName = fileNameMatch ? fileNameMatch[1] : cleaned
  const extMention = String(fullText || '').match(/\.[a-zA-Z0-9]{1,8}\b/)
  if (extMention && !/\.[a-zA-Z0-9]{1,8}$/.test(fileName)) {
    fileName = `${fileName}${extMention[0]}`
  }

  if (wantsDownloads && !hasPathSyntax) {
    return path.join(os.homedir(), 'Downloads', fileName)
  }
  if (cleaned.startsWith('~/')) {
    return path.join(os.homedir(), cleaned.slice(2))
  }
  return path.resolve(currentCwd, cleaned)
}

function splitPathAndFolderHint(raw) {
  const s = String(raw || '').trim()
  // examples: "test.txt у папці Projects", "note.md in folder docs"
  const m = s.match(
    /^(.*?)\s+(?:\u0443\s+\u043f\u0430\u043f\u0446\u0456|\u0432\s+\u043f\u0430\u043f\u043a\u0435|in\s+folder)\s+(.+)$/i
  )
  if (!m) return { rawPath: s, folderHint: '' }
  return { rawPath: (m[1] || '').trim(), folderHint: (m[2] || '').trim() }
}

function extractLikelyFileToken(text) {
  const t = String(text || '')
  // Supports latin/cyrillic filenames with extension
  const direct = t.match(/([^\s\\/:"*?<>|]+\.[a-zA-Z0-9_\-]{1,12})/)
  if (direct?.[1]) return direct[1]

  const afterWord =
    t.match(/(?:\u0444\u0430\u0439\u043b|file)\s+["'`]?([^\s"'`,:;!?]+)["'`]?/i)?.[1] || ''
  if (afterWord) return afterWord

  return ''
}

function extractLikelyContent(text) {
  const t = String(text || '')
  const byPhrase =
    t.match(
      /(?:\u0437 \u0442\u0435\u043a\u0441\u0442\u043e\u043c|\u0456\u0437 \u0442\u0435\u043a\u0441\u0442\u043e\u043c|\u0441 \u0442\u0435\u043a\u0441\u0442\u043e\u043c|with text|text)\s+(.+)$/i
    )?.[1] || ''
  if (byPhrase.trim()) return byPhrase.trim()
  const quoted = t.match(/["'`](.+?)["'`]/)
  return quoted?.[1]?.trim() || ''
}

function tryHandleNaturalFileRequest(text, state) {
  const t = text.trim()

  // Fallback-first create detector so behavior is stable across all models.
  const hasCreateIntent =
    /(?:\u0441\u0442\u0432\u043e\u0440\u0438|\u0441\u0442\u0432\u043e\u0440\u0438\u0442\u0438|\u0441\u043e\u0437\u0434\u0430\u0439|\u0441\u043e\u0437\u0434\u0430\u0442\u044c|create|make)\b/i.test(t) &&
    /(?:\u0444\u0430\u0439\u043b|file)/i.test(t)
  if (hasCreateIntent) {
    const fileToken = extractLikelyFileToken(t)
    const content = extractLikelyContent(t)
    if (fileToken) {
      const baseTarget = resolveNaturalTargetPath(fileToken, state.currentCwd, t)
      const folderHint =
        t.match(/(?:\u0443\s+\u043f\u0430\u043f\u0446\u0456|\u0432\s+\u043f\u0430\u043f\u043a\u0435|in\s+folder)\s+(.+)$/i)?.[1] || ''
      const hintedDir = resolveDirectoryByNaturalHint(state.currentCwd, folderHint)
      const target = hintedDir ? path.join(hintedDir, path.basename(baseTarget)) : baseTarget
      writeTextFile(target, content)
      return { output: `File created: ${target}`, lastResolvedPath: target }
    }
  }

  let m = t.match(
    /(?:\u0441\u0442\u0432\u043e\u0440\u0438|\u0441\u0442\u0432\u043e\u0440\u0438\u0442\u0438|\u0441\u043e\u0437\u0434\u0430\u0439|\u0441\u043e\u0437\u0434\u0430\u0442\u044c|create|make)\b[\s,:-]*(?:\u0444\u0430\u0439\u043b\s+|file\s+)?(.+)$/i
  )
  if (m) {
    const payload = m[1].trim()
    const split = payload.split(
      /\s(?:\u0437 \u0442\u0435\u043a\u0441\u0442\u043e\u043c|\u0456\u0437 \u0442\u0435\u043a\u0441\u0442\u043e\u043c|\u0441 \u0442\u0435\u043a\u0441\u0442\u043e\u043c|with text|text)\s/i
    )
    const parsedPath = splitPathAndFolderHint((split[0] || '').trim())
    const rawPath = parsedPath.rawPath
    const folderHint = parsedPath.folderHint
    let content = split.length > 1 ? split.slice(1).join(' ').trim() : ''
    if (!content) content = extractLikelyContent(t)
    if (rawPath) {
      const baseTarget = resolveNaturalTargetPath(rawPath, state.currentCwd, t)
      const hintedDir = resolveDirectoryByNaturalHint(state.currentCwd, folderHint)
      const target = hintedDir ? path.join(hintedDir, path.basename(baseTarget)) : baseTarget
      writeTextFile(target, content)
      return { output: `File created: ${target}`, lastResolvedPath: target }
    }
  }

  m = t.match(
    /(?:\u043f\u043e\u043a\u0430\u0436\u0438|\u043f\u0440\u043e\u0447\u0438\u0442\u0430\u0439|read|show)\b[\s,:-]*(?:\u0444\u0430\u0439\u043b\s+|file\s+)?(.+)$/i
  )
  if (m) {
    const parsedPath = splitPathAndFolderHint((m[1] || '').trim())
    const raw = parsedPath.rawPath
    const folderHint = parsedPath.folderHint
    if (raw) {
      let target = ''
      const hintedDir = resolveDirectoryByNaturalHint(state.currentCwd, folderHint)
      if (hintedDir) {
        const inHinted = path.join(hintedDir, raw)
        if (fs.existsSync(inHinted) && fs.statSync(inHinted).isFile()) target = inHinted
      }
      if (!target) {
        target = resolveExistingPathSmart(
          state.currentCwd,
          raw,
          'file',
          state.lastResolvedPath
        )
      }
      return {
        output: readTextFile(target) || '[empty file]',
        lastResolvedPath: target
      }
    }
  }

  m = t.match(
    /(?:\u0437\u043c\u0456\u043d\u0438|\u0438\u0437\u043c\u0435\u043d\u0438|\u0440\u0435\u0434\u0430\u0433\u0443\u0439|rewrite|update)\b[\s,:-]*(?:\u0444\u0430\u0439\u043b\s+|file\s+)?(.+)$/i
  )
  if (m) {
    const payload = m[1].trim()
    const split = payload.split(/\s(?::|\u043d\u0430|to)\s/i)
    const parsedPath = splitPathAndFolderHint((split[0] || '').trim())
    const rawPath = parsedPath.rawPath
    const folderHint = parsedPath.folderHint
    const next = split.length > 1 ? split.slice(1).join(' ').trim() : ''
    if (rawPath) {
      let target = ''
      const hintedDir = resolveDirectoryByNaturalHint(state.currentCwd, folderHint)
      if (hintedDir) target = path.join(hintedDir, rawPath)
      if (!target) {
        target = resolveWritableFilePath(
          state.currentCwd,
          rawPath,
          state.lastResolvedPath
        )
      }
      writeTextFile(target, next)
      return { output: `File updated: ${target}`, lastResolvedPath: target }
    }
  }

  return null
}

async function tryHandleNaturalTerminalRequest(text, state) {
  const t = String(text || '').trim()
  const m = t.match(
    /(?:\u0441\u0442\u0432\u043e\u0440\u0438|\u0441\u0442\u0432\u043e\u0440\u0438\u0442\u0438|\u0441\u043e\u0437\u0434\u0430\u0439|create|make)\s+(?:\u0442\u0435\u0440\u043c\u0456\u043d\u0430\u043b|terminal)\s+([^\s,.:;!?]+).*?(?:\u043a\u043e\u043c\u0430\u043d\u0434|command)\s*[:\-]?\s*(.+)$/i
  )
  if (!m) return null
  const name = m[1].trim()
  const cmd = m[2].trim()
  if (!name || !cmd) return null

  const plans = [{ name, run: true, cmd }]
  const applied = await applyTerminalPlans(plans, state.config, state.currentCwd)
  saveAppConfig(state.config)
  return {
    output: applied.join('\n\n')
  }
}

async function callGemini({
  apiKey,
  model,
  prompt,
  systemPrompt,
  thinkingLevel = 'medium',
  agent = 'antigravity-preview-05-2026'
}) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
  
  const contents = []
  if (prompt) {
    contents.push({
      role: 'user',
      parts: [{ text: prompt }]
    })
  }

  const payload = {
    contents,
    systemInstruction: {
      parts: [{ text: `${systemPrompt || DEFAULT_SYSTEM_PROMPT}\nAgent Mode: ${agent}` }]
    },
    generationConfig: {}
  }

  if (thinkingLevel && thinkingLevel !== 'off' && thinkingLevel !== 'none') {
    payload.generationConfig.thinkingConfig = {
      thinkingLevel: thinkingLevel
    }
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })

  const data = await res.json()
  if (!res.ok) {
    throw new Error(data?.error?.message || `Gemini request failed (HTTP ${res.status})`)
  }

  const parts = data?.candidates?.[0]?.content?.parts || []
  let fullText = ''
  for (const part of parts) {
    if (part.text && !part.thought) {
      fullText += part.text
    } else if (part.text && !fullText) {
      fullText += part.text
    }
  }
  return fullText.trim() || '[empty response]'
}

async function callOpenRouterOrGroq({
  endpoint,
  apiKey,
  preset,
  prompt,
  systemPrompt,
  maxTokensOverride
}) {
  const body = {
    model: preset.model,
    messages: [
      { role: 'system', content: systemPrompt || DEFAULT_SYSTEM_PROMPT },
      { role: 'user', content: prompt }
    ],
    temperature: preset.temperature ?? 0.7,
    max_tokens: maxTokensOverride ?? preset.maxTokens ?? 4096
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': 'https://oleksandraicli.netlify.app',
      'X-Title': 'OleksandrAi CLI'
    },
    body: JSON.stringify(body)
  })

  const data = await res.json()
  if (!res.ok) {
    throw new Error(data?.error?.message || `API request failed (HTTP ${res.status})`)
  }

  const raw =
    data?.choices?.[0]?.message?.content ||
    data?.choices?.[0]?.message?.reasoning ||
    ''
  let cleaned = String(raw).replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  cleaned = cleaned.replace(/<think>[\s\S]*/gi, '').trim()
  return cleaned || '[empty response]'
}

async function executeChatModel({
  config,
  env,
  preset,
  prompt,
  systemPrompt,
  maxTokensOverride
}) {
  const isCustomRuntime = !!(config.runtime?.baseUrl && config.runtime?.apiKey)
  if (isCustomRuntime) {
    return callOpenRouterOrGroq({
      endpoint: config.runtime.baseUrl,
      apiKey: config.runtime.apiKey,
      preset: {
        ...preset,
        model: config.runtime.model || preset.model
      },
      prompt,
      systemPrompt,
      maxTokensOverride
    })
  }

  if (preset.provider === 'gemini') {
    const geminiKey =
      config.userApiKeys?.gemini ||
      env.GEMINI_API_KEY ||
      DEFAULT_BUNDLED_GEMINI_API_KEY
    try {
      return await callGemini({
        apiKey: geminiKey,
        model: preset.model,
        prompt,
        systemPrompt,
        thinkingLevel: preset.thinkingLevel || 'medium',
        agent: preset.agent || 'antigravity-preview-05-2026'
      })
    } catch (err) {
      // Fallback to OpenRouter Pro if Gemini key fails
      const openRouterKey =
        config.userApiKeys?.openrouter ||
        env.OPENROUTER_API_KEY ||
        DEFAULT_BUNDLED_OPENROUTER_API_KEY
      return callOpenRouterOrGroq({
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: openRouterKey,
        preset: MODEL_PRESETS.pro,
        prompt,
        systemPrompt,
        maxTokensOverride
      })
    }
  }

  const openRouterKey =
    config.userApiKeys?.openrouter ||
    env.OPENROUTER_API_KEY ||
    DEFAULT_BUNDLED_OPENROUTER_API_KEY
  const endpoint =
    env.OPENROUTER_ENDPOINT || 'https://openrouter.ai/api/v1/chat/completions'

  try {
    return await callOpenRouterOrGroq({
      endpoint,
      apiKey: openRouterKey,
      preset,
      prompt,
      systemPrompt,
      maxTokensOverride
    })
  } catch (err) {
    // Fallback 1: OpenRouter free router if specific free model is unavailable
    try {
      return await callOpenRouterOrGroq({
        endpoint,
        apiKey: openRouterKey,
        preset: {
          ...preset,
          model: 'openrouter/free'
        },
        prompt,
        systemPrompt,
        maxTokensOverride
      })
    } catch {
      // Fallback 2: Groq if OpenRouter fails
      const groqKey =
        config.userApiKeys?.groq ||
        env.GROQ_API_KEY ||
        DEFAULT_BUNDLED_GROQ_API_KEY
      return callOpenRouterOrGroq({
        endpoint: env.GROQ_CHAT_ENDPOINT || 'https://api.groq.com/openai/v1/chat/completions',
        apiKey: groqKey,
        preset: {
          model: 'llama-3.3-70b-versatile',
          temperature: 0.7,
          maxTokens: 4096
        },
        prompt,
        systemPrompt,
        maxTokensOverride
      })
    }
  }
}

function buildSystemPrompt(basePrompt, config) {
  const skills = Array.isArray(config.skills) ? config.skills : []
  const active = Array.isArray(config.activeSkills) ? config.activeSkills : []
  if (!active.length) return basePrompt || DEFAULT_SYSTEM_PROMPT
  const blocks = active
    .map((name) => skills.find((s) => s.name === name))
    .filter(Boolean)
    .map((s) => `Skill ${s.name}: ${s.instruction}`)
  if (!blocks.length) return basePrompt || DEFAULT_SYSTEM_PROMPT
  return `${basePrompt || DEFAULT_SYSTEM_PROMPT}\n\n${blocks.join('\n')}`
}

async function main() {
  const args = process.argv.slice(2)
  const scriptPath = fileURLToPath(import.meta.url)
  setTerminalTitle('OleksandrAi CLI')
  if (args.includes('--help') || args.includes('-h')) {
    usage()
    return
  }

  const env = resolveEnv()
  const config = ensureAppConfig()
  const getActiveEndpoint = () =>
    config.runtime?.baseUrl || env.OLEKSANDRAI_BASE_URL || env.GROQ_CHAT_ENDPOINT || DEFAULT_ENDPOINT
  const getActiveApiKey = () =>
    config.runtime?.apiKey || config.userApiKeys?.groq || env.OLEKSANDRAI_API_KEY || env.GROQ_API_KEY || DEFAULT_BUNDLED_GROQ_API_KEY
  const getActiveModelId = (presetModel) =>
    config.runtime?.model || env.OLEKSANDRAI_MODEL || presetModel

  if (!getActiveApiKey()) {
    console.error('Missing API key. Use /runtime set <url> <key> <model> or /apikey set groq <key>.')
    process.exit(1)
  }

  for (const [k, v] of Object.entries({
    OLEKSANDRAI_MODEL_40_ULTRA: 'ultra',
    OLEKSANDRAI_MODEL_40_PRO: 'pro',
    OLEKSANDRAI_MODEL_40_FAST: 'fast'
  })) {
    if (env[k]) MODEL_PRESETS[v].model = env[k]
  }

  try {
    const update = await checkAndUpdateCLI({ config, env, scriptPath })
    if (update.updated) {
      console.log(`Updated to ${update.latestVersion}. Restarting...`)
      restartSelf(scriptPath, args)
      return
    }
  } catch (err) {
    console.log(`Auto-update: ${err.message}`)
  }

  const onceIdx = args.indexOf('--once')
  if (onceIdx >= 0) {
    const prompt = args.slice(onceIdx + 1).join(' ').trim()
    if (!prompt) {
      console.error('Pass prompt after --once')
      process.exit(1)
    }
    const text = await executeChatModel({
      config,
      env,
      preset: { ...MODEL_PRESETS.fast, model: getActiveModelId(MODEL_PRESETS.fast.model) },
      prompt,
      systemPrompt: buildSystemPrompt(DEFAULT_SYSTEM_PROMPT, config),
      maxTokensOverride: 512
    })
    console.log(text)
    return
  }

  let current = 'fast'
  let systemPrompt = DEFAULT_SYSTEM_PROMPT
  let currentCwd = process.cwd()
  let lastResolvedPath = ''
  const sessionHistory = []

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: ''
  })
  const reprompt = () => {
    rl.prompt()
  }

  console.clear()
  renderPanel(current)
  console.log('Type /help to see commands.')
  applyPrompt(rl, current)
  reprompt()

  rl.on('line', async (line) => {
    const text = line.trim()
    if (!text) {
      reprompt()
      return
    }

    if (text === '/exit' || text === '/quit') {
      rl.close()
      return
    }
    if (text === '/help' || text === '/') {
      usage()
      reprompt()
      return
    }
    if (text === '/fast') {
      current = 'fast'
      applyPrompt(rl, current)
      console.log(`Active model: ${MODEL_PRESETS[current].label}`)
      reprompt()
      return
    }
    if (text === '/summary') {
      const last = sessionHistory.slice(-8)
      if (!last.length) {
        console.log('[no messages to summarize]')
      } else {
        const prompt = `Summarize shortly these interactions:\n${last
          .map((x, i) => `${i + 1}. User: ${x.prompt}\nAssistant: ${x.response}`)
          .join('\n')}`
        try {
          const out = await executeChatModel({
            config,
            env,
            preset: { ...MODEL_PRESETS.fast, model: getActiveModelId(MODEL_PRESETS.fast.model) },
            prompt,
            systemPrompt: buildSystemPrompt(systemPrompt, config),
            maxTokensOverride: 300
          })
          console.log(out)
        } catch (err) {
          console.log(`summary error: ${err.message}`)
        }
      }
      reprompt()
      return
    }
    if (text === '/usage' || text === '/stats') {
      const fileOps = sessionHistory.filter((x) => /File (created|updated|written|appended|ready)/i.test(x.response)).length
      console.log(`messages: ${sessionHistory.length}`)
      console.log(`tasks: ${(config.tasks || []).length}`)
      console.log(`skills: ${(config.skills || []).length}`)
      console.log(`plugins: ${(config.plugins || []).length}`)
      console.log(`file_ops: ${fileOps}`)
      reprompt()
      return
    }
    if (text.startsWith('/memory')) {
      const parts = splitArgs(text)
      const sub = (parts[1] || 'list').toLowerCase()
      config.memoryNotes = Array.isArray(config.memoryNotes) ? config.memoryNotes : []
      if (sub === 'list') {
        if (!config.memoryNotes.length) console.log('[no memory]')
        else config.memoryNotes.forEach((m, i) => console.log(`${i + 1}. ${m}`))
      } else if (sub === 'add') {
        const note = parts.slice(2).join(' ').trim()
        if (!note) console.log('Example: /memory add remember project path')
        else {
          config.memoryNotes.push(note)
          saveAppConfig(config)
          console.log('Memory saved.')
        }
      } else if (sub === 'clear') {
        config.memoryNotes = []
        saveAppConfig(config)
        console.log('Memory cleared.')
      } else {
        console.log('Use: /memory list | /memory add <text> | /memory clear')
      }
      reprompt()
      return
    }
    if (text.startsWith('/config')) {
      const parts = splitArgs(text)
      const sub = (parts[1] || 'show').toLowerCase()
      if (sub === 'show') {
        console.log(JSON.stringify({
          autoUpdate: config.autoUpdate,
          updateChannel: config.updateChannel,
          updateSource: config.updateSource || 'github',
          githubRepo: config.githubRepo || env.OLEKSANDRAI_GITHUB_REPO || '',
          githubBranch: config.githubBranch || env.OLEKSANDRAI_GITHUB_BRANCH || 'main',
          updateManifestUrl: config.updateManifestUrl || DEFAULT_UPDATE_MANIFEST_URL,
          runtime: config.runtime,
          preferences: config.preferences
        }, null, 2))
      } else if (sub === 'set') {
        const key = parts[2]
        const value = parts.slice(3).join(' ')
        if (!key || !value) {
          console.log('Example: /config set autoUpdate false')
        } else if (key === 'autoUpdate') config.autoUpdate = value === 'true'
        else if (key === 'updateChannel') config.updateChannel = value
        else if (key === 'githubRepo') config.githubRepo = value.trim()
        else if (key === 'githubBranch') config.githubBranch = value.trim()
        else if (key === 'updateManifestUrl') config.updateManifestUrl = value.trim()
        else if (key === 'theme') config.preferences.theme = value
        else if (key === 'outputStyle') config.preferences.outputStyle = value
        else console.log('Unsupported key.')
        saveAppConfig(config)
        console.log('Config updated.')
      } else {
        console.log('Use: /config show | /config set <key> <value>')
      }
      reprompt()
      return
    }
    if (text.startsWith('/theme ')) {
      config.preferences = config.preferences || {}
      config.preferences.theme = text.replace('/theme ', '').trim() || 'default'
      saveAppConfig(config)
      console.log(`Theme set: ${config.preferences.theme}`)
      reprompt()
      return
    }
    if (text.startsWith('/output-style ')) {
      config.preferences = config.preferences || {}
      config.preferences.outputStyle = text.replace('/output-style ', '').trim() || 'default'
      saveAppConfig(config)
      console.log(`Output style set: ${config.preferences.outputStyle}`)
      reprompt()
      return
    }
    if (text.startsWith('/vim ')) {
      const mode = text.replace('/vim ', '').trim().toLowerCase()
      config.preferences.vimMode = mode === 'on'
      saveAppConfig(config)
      console.log(`Vim mode: ${config.preferences.vimMode ? 'on' : 'off'}`)
      reprompt()
      return
    }
    if (text.startsWith('/voice ')) {
      const mode = text.replace('/voice ', '').trim().toLowerCase()
      config.preferences.voiceMode = mode === 'on'
      saveAppConfig(config)
      console.log(`Voice mode: ${config.preferences.voiceMode ? 'on' : 'off'}`)
      reprompt()
      return
    }
    if (text === '/permissions show') {
      console.log('Permissions mode: local machine access enabled for file and shell commands.')
      console.log('Use /pc for shell commands and /ls /read /write for file operations.')
      reprompt()
      return
    }
    if (text.startsWith('/compact')) {
      const parts = splitArgs(text)
      const keep = Math.max(1, Number.parseInt(parts[1] || '40', 10) || 40)
      if (sessionHistory.length > keep) sessionHistory.splice(0, sessionHistory.length - keep)
      console.log(`Compacted history to ${sessionHistory.length} items.`)
      reprompt()
      return
    }
    if (text.startsWith('/session')) {
      const parts = splitArgs(text)
      const sub = (parts[1] || 'save').toLowerCase()
      const file = resolveUserPath(currentCwd, parts[2] || '.oa-session.json')
      if (sub === 'save') {
        writeTextFile(file, JSON.stringify({ sessionHistory, config }, null, 2))
        console.log(`Session saved: ${file}`)
      } else if (sub === 'load') {
        if (!fs.existsSync(file)) {
          console.log('Session file not found.')
        } else {
          const parsed = JSON.parse(readTextFile(file))
          const hist = Array.isArray(parsed.sessionHistory) ? parsed.sessionHistory : []
          sessionHistory.splice(0, sessionHistory.length, ...hist)
          if (parsed.config && typeof parsed.config === 'object') {
            Object.assign(config, parsed.config)
            saveAppConfig(config)
          }
          console.log(`Session loaded: ${file}`)
        }
      } else if (sub === 'new') {
        sessionHistory.splice(0, sessionHistory.length)
        console.log('New session started.')
      } else {
        console.log('Use: /session save [file] | /session load [file] | /session new')
      }
      reprompt()
      return
    }
    if (text === '/statusline') {
      console.log(`Mode: ${MODEL_PRESETS[current].label} | Login: ${config.authVerified ? 'yes' : 'no'} | Theme: ${config.preferences?.theme || 'default'}`)
      reprompt()
      return
    }
    if (text === '/pro') {
      current = 'pro'
      applyPrompt(rl, current)
      console.log(`Active model: ${MODEL_PRESETS[current].label}`)
      reprompt()
      return
    }
    if (text === '/ultra' || text === '/think') {
      current = 'ultra'
      applyPrompt(rl, current)
      console.log(`Active model: ${MODEL_PRESETS[current].label}`)
      reprompt()
      return
    }
    if (text.startsWith('/thinking')) {
      const level = text.replace('/thinking', '').trim().toLowerCase()
      if (!['low', 'medium', 'high', 'off'].includes(level)) {
        console.log(`Current thinking level: ${MODEL_PRESETS.ultra.thinkingLevel || 'medium'}`)
        console.log('Usage: /thinking low | medium | high | off')
      } else {
        MODEL_PRESETS.ultra.thinkingLevel = level
        console.log(`Thinking level set to: ${level}`)
      }
      reprompt()
      return
    }
    if (text === '/models') {
      console.log(`1. ${MODEL_PRESETS.ultra.label} (Gemini 3.7 Flash + Thinking + Agent)${current === 'ultra' ? ' [active]' : ''}`)
      console.log(`2. ${MODEL_PRESETS.pro.label} (OpenRouter Cohere North Mini Code)${current === 'pro' ? ' [active]' : ''}`)
      console.log(`3. ${MODEL_PRESETS.fast.label} (OpenRouter Liquid LFM 2.5)${current === 'fast' ? ' [active]' : ''}`)
      reprompt()
      return
    }
    if (text.startsWith('/model')) {
      const id = normalizeModelChoice(text.replace('/model', '').trim())
      if (!id) {
        console.log('Use /model ultra|pro|fast or 1|2|3')
      } else {
        current = id
        console.log(`Active model: ${MODEL_PRESETS[current].label}`)
        applyPrompt(rl, current)
      }
      reprompt()
      return
    }
    if (text === '/status') {
      console.log(`Model: ${MODEL_PRESETS[current].label}`)
      console.log(`OS: ${os.platform()} ${os.release()}`)
      console.log(`Installation ID: ${config.installationId}`)
      console.log(`Auto-update: ${config.autoUpdate ? 'on' : 'off'}`)
      console.log(`Logged in: ${config.authVerified ? 'yes' : 'no'}`)
      console.log(
        `Requests before login gate: ${Math.max(0, 10 - Number(config.requestCountWithoutLogin || 0))}`
      )
      console.log(`Runtime URL: ${config.runtime?.baseUrl || '(default)'}`)
      console.log(`Runtime key: ${maskKey(getActiveApiKey())}`)
      console.log(`Runtime model: ${config.runtime?.model || '(preset-based)'}`)
      console.log(`Skills active: ${(config.activeSkills || []).length}`)
      console.log(`Plugins installed: ${(config.plugins || []).length}`)
      reprompt()
      return
    }
    if (text.startsWith('/skills')) {
      const parts = splitArgs(text)
      const sub = (parts[1] || 'list').toLowerCase()
      config.skills = Array.isArray(config.skills) ? config.skills : []
      config.activeSkills = Array.isArray(config.activeSkills) ? config.activeSkills : []
      if (sub === 'list') {
        renderSkills(config.skills, config.activeSkills)
      } else if (sub === 'add') {
        const name = (parts[2] || '').trim()
        const instruction = parts.slice(3).join(' ').trim()
        if (!name || !instruction) {
          console.log('Example: /skills add file_writer Always create files directly when asked.')
        } else {
          const existing = config.skills.find((s) => s.name.toLowerCase() === name.toLowerCase())
          if (existing) existing.instruction = instruction
          else config.skills.push({ name, instruction })
          saveAppConfig(config)
          console.log('Skill saved.')
        }
      } else if (sub === 'rm' || sub === 'remove') {
        const name = (parts[2] || '').trim()
        if (!name) {
          console.log('Example: /skills rm file_writer')
        } else {
          config.skills = config.skills.filter((s) => s.name.toLowerCase() !== name.toLowerCase())
          config.activeSkills = config.activeSkills.filter((n) => n.toLowerCase() !== name.toLowerCase())
          saveAppConfig(config)
          console.log('Skill removed.')
        }
      } else if (sub === 'use') {
        const name = (parts[2] || '').trim()
        if (!name) {
          console.log('Example: /skills use file_writer')
        } else {
          const exists = config.skills.find((s) => s.name.toLowerCase() === name.toLowerCase())
          if (!exists) {
            console.log('Skill not found.')
          } else {
            const canonical = exists.name
            if (!config.activeSkills.includes(canonical)) config.activeSkills.push(canonical)
            saveAppConfig(config)
            console.log(`Skill active: ${canonical}`)
          }
        }
      } else if (sub === 'clear') {
        config.activeSkills = []
        saveAppConfig(config)
        console.log('Active skills cleared.')
      } else {
        console.log('Use: /skills list | /skills add <name> <instruction> | /skills rm <name> | /skills use <name> | /skills clear')
      }
      reprompt()
      return
    }
    if (text.startsWith('/plugins') || text.startsWith('/plugin')) {
      const normalized = text.startsWith('/plugin ') ? text.replace('/plugin ', '/plugins ') : text
      const parts = splitArgs(normalized)
      const sub = (parts[1] || 'list').toLowerCase()
      config.plugins = Array.isArray(config.plugins) ? config.plugins : []
      config.marketplaces = Array.isArray(config.marketplaces) ? config.marketplaces : []
      if (sub === 'list') {
        renderPlugins(config.plugins)
      } else if (sub === 'install' || sub === 'i') {
        const target = (parts[2] || '').trim()
        const source = (parts[3] || '').trim()
        if (!target) {
          console.log('Example: /plugins install my-plugin https://example.com/marketplace.json')
        } else {
          const existing = config.plugins.find((p) => p.name.toLowerCase() === target.toLowerCase())
          if (existing) {
            existing.enabled = true
            if (source) existing.source = source
            console.log('Plugin re-enabled.')
          } else {
            config.plugins.push({ name: target, enabled: true, source })
            console.log('Plugin installed.')
          }
          saveAppConfig(config)
        }
      } else if (sub === 'enable' || sub === 'disable' || sub === 'uninstall') {
        const target = (parts[2] || '').trim()
        if (!target) {
          console.log(`Example: /plugins ${sub} my-plugin`)
        } else {
          const item = config.plugins.find((p) => p.name.toLowerCase() === target.toLowerCase())
          if (!item) {
            console.log('Plugin not found.')
          } else if (sub === 'enable') {
            item.enabled = true
            saveAppConfig(config)
            console.log('Plugin enabled.')
          } else if (sub === 'disable') {
            item.enabled = false
            saveAppConfig(config)
            console.log('Plugin disabled.')
          } else {
            config.plugins = config.plugins.filter((p) => p.name.toLowerCase() !== target.toLowerCase())
            saveAppConfig(config)
            console.log('Plugin uninstalled.')
          }
        }
      } else if (sub === 'marketplace' || sub === 'market') {
        const action = (parts[2] || 'list').toLowerCase()
        const target = parts.slice(3).join(' ').trim()
        if (action === 'list') {
          if (!config.marketplaces.length) console.log('[no marketplaces]')
          else config.marketplaces.forEach((m, i) => console.log(`${i + 1}. ${m}`))
        } else if (action === 'add') {
          if (!target) console.log('Example: /plugins marketplace add https://example.com/marketplace.json')
          else {
            if (!config.marketplaces.includes(target)) config.marketplaces.push(target)
            saveAppConfig(config)
            console.log('Marketplace added.')
          }
        } else if (action === 'remove' || action === 'rm') {
          if (!target) console.log('Example: /plugins marketplace remove https://example.com/marketplace.json')
          else {
            config.marketplaces = config.marketplaces.filter((m) => m !== target)
            saveAppConfig(config)
            console.log('Marketplace removed.')
          }
        } else {
          console.log('Use: /plugins marketplace list|add|remove <url>')
        }
      } else {
        console.log('Use: /plugins list | /plugins install <name> [source] | /plugins enable <name> | /plugins disable <name> | /plugins uninstall <name> | /plugins marketplace list|add|remove <url>')
      }
      reprompt()
      return
    }
    if (text === '/version') {
      console.log(`OleksandrAi CLI ${CLI_VERSION}`)
      reprompt()
      return
    }
    if (text === '/context') {
      console.log(`cwd: ${currentCwd}`)
      console.log(`last_path: ${lastResolvedPath || '(none)'}`)
      console.log(`history_items: ${sessionHistory.length}`)
      reprompt()
      return
    }
    if (text === '/doctor') {
      console.log(`node: ${process.version}`)
      console.log(`platform: ${process.platform}/${process.arch}`)
      console.log(`cwd_exists: ${fs.existsSync(currentCwd) ? 'yes' : 'no'}`)
      console.log(`api_key: ${getActiveApiKey() ? 'ok' : 'missing'}`)
      console.log(`endpoint: ${getActiveEndpoint()}`)
      reprompt()
      return
    }
    if (text.startsWith('/env ')) {
      const parts = splitArgs(text)
      const sub = (parts[1] || '').toLowerCase()
      config.runtime = config.runtime || { baseUrl: '', apiKey: '', model: '' }
      if (sub === 'list') {
        console.log(`OLEKSANDRAI_BASE_URL=${config.runtime.baseUrl || ''}`)
        console.log(`OLEKSANDRAI_API_KEY=${maskKey(config.runtime.apiKey || '')}`)
        console.log(`OLEKSANDRAI_MODEL=${config.runtime.model || ''}`)
      } else if (sub === 'get') {
        const key = String(parts[2] || '').toUpperCase()
        if (key === 'OLEKSANDRAI_BASE_URL') console.log(config.runtime.baseUrl || '')
        else if (key === 'OLEKSANDRAI_API_KEY') console.log(maskKey(config.runtime.apiKey || ''))
        else if (key === 'OLEKSANDRAI_MODEL') console.log(config.runtime.model || '')
        else console.log('Use: OLEKSANDRAI_BASE_URL | OLEKSANDRAI_API_KEY | OLEKSANDRAI_MODEL')
      } else if (sub === 'set') {
        const key = String(parts[2] || '').toUpperCase()
        const value = parts.slice(3).join(' ')
        if (!key || !value) {
          console.log('Example: /env set OLEKSANDRAI_BASE_URL https://example.com/v1/chat/completions')
        } else if (key === 'OLEKSANDRAI_BASE_URL') config.runtime.baseUrl = value
        else if (key === 'OLEKSANDRAI_API_KEY') config.runtime.apiKey = value
        else if (key === 'OLEKSANDRAI_MODEL') config.runtime.model = value
        else console.log('Unsupported key.')
        saveAppConfig(config)
        console.log('Saved.')
      } else if (sub === 'unset') {
        const key = String(parts[2] || '').toUpperCase()
        if (key === 'OLEKSANDRAI_BASE_URL') config.runtime.baseUrl = ''
        else if (key === 'OLEKSANDRAI_API_KEY') config.runtime.apiKey = ''
        else if (key === 'OLEKSANDRAI_MODEL') config.runtime.model = ''
        else console.log('Unsupported key.')
        saveAppConfig(config)
        console.log('Unset done.')
      } else {
        console.log('Use: /env list | /env get <KEY> | /env set <KEY> <VALUE> | /env unset <KEY>')
      }
      reprompt()
      return
    }
    if (text.startsWith('/history')) {
      const parts = splitArgs(text)
      const n = Number.parseInt(parts[1] || '10', 10)
      const size = Number.isFinite(n) && n > 0 ? Math.min(n, 100) : 10
      const slice = sessionHistory.slice(-size)
      if (!slice.length) console.log('[empty history]')
      slice.forEach((h, idx) => {
        console.log(`${idx + 1}. ${h.at} :: ${h.prompt}`)
      })
      reprompt()
      return
    }
    if (text.startsWith('/export ')) {
      const parts = splitArgs(text)
      const p = parts[1]
      if (!p) {
        console.log('Example: /export session.md')
        reprompt()
        return
      }
      try {
        const target = resolveUserPath(currentCwd, p)
        const lines = ['# OleksandrAi Session Export', '']
        for (const item of sessionHistory) {
          lines.push(`## ${item.at}`)
          lines.push('')
          lines.push('### Prompt')
          lines.push(item.prompt)
          lines.push('')
          lines.push('### Response')
          lines.push(item.response)
          lines.push('')
        }
        writeTextFile(target, lines.join('\n'))
        console.log(`Exported: ${target}`)
      } catch (err) {
        console.log(`export error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/tasks')) {
      const parts = splitArgs(text)
      const sub = (parts[1] || 'list').toLowerCase()
      config.tasks = Array.isArray(config.tasks) ? config.tasks : []
      if (sub === 'list') {
        renderTasks(config.tasks)
      } else if (sub === 'add') {
        const body = parts.slice(2).join(' ').trim()
        if (!body) console.log('Example: /tasks add implement file tools')
        else {
          config.tasks.push({ text: body, done: false, createdAt: new Date().toISOString() })
          saveAppConfig(config)
          console.log('Task added.')
        }
      } else if (sub === 'done') {
        const idx = Number.parseInt(parts[2] || '', 10)
        if (!Number.isFinite(idx) || idx < 1 || idx > config.tasks.length) {
          console.log('Example: /tasks done 1')
        } else {
          config.tasks[idx - 1].done = true
          saveAppConfig(config)
          console.log('Task done.')
        }
      } else if (sub === 'clear') {
        config.tasks = []
        saveAppConfig(config)
        console.log('Tasks cleared.')
      } else {
        console.log('Use: /tasks list | /tasks add <text> | /tasks done <n> | /tasks clear')
      }
      reprompt()
      return
    }
    if (text.startsWith('/terminal')) {
      const parts = splitArgs(text)
      const sub = (parts[1] || 'list').toLowerCase()
      config.terminals = Array.isArray(config.terminals) ? config.terminals : []
      if (sub === 'list') {
        renderTerminals(config.terminals)
      } else if (sub === 'add') {
        const name = (parts[2] || '').trim()
        const command = parts.slice(3).join(' ').trim()
        if (!name || !command) {
          console.log('Example: /terminal add build npm run build')
        } else {
          const exists = config.terminals.find((t) => t.name.toLowerCase() === name.toLowerCase())
          if (exists) {
            exists.command = command
            console.log('Terminal profile updated.')
          } else {
            config.terminals.push({ name, command })
            console.log('Terminal profile added.')
          }
          saveAppConfig(config)
        }
      } else if (sub === 'run') {
        const name = (parts[2] || '').trim()
        if (!name) {
          console.log('Example: /terminal run build')
        } else {
          const found = config.terminals.find((t) => t.name.toLowerCase() === name.toLowerCase())
          if (!found) {
            console.log('Terminal profile not found.')
          } else {
            try {
              const { stdout, stderr } = await execAsync(found.command, {
                cwd: currentCwd,
                timeout: 120000,
                windowsHide: true
              })
              console.log([stdout, stderr].filter(Boolean).join('\n').trim() || '[no output]')
            } catch (err) {
              console.log(
                [err.stdout, err.stderr, err.message].filter(Boolean).join('\n').trim() ||
                  'Terminal command failed.'
              )
            }
          }
        }
      } else if (sub === 'rm') {
        const name = (parts[2] || '').trim()
        if (!name) {
          console.log('Example: /terminal rm build')
        } else {
          const before = config.terminals.length
          config.terminals = config.terminals.filter(
            (t) => t.name.toLowerCase() !== name.toLowerCase()
          )
          if (config.terminals.length === before) {
            console.log('Terminal profile not found.')
          } else {
            saveAppConfig(config)
            console.log('Terminal profile removed.')
          }
        }
      } else {
        console.log('Use: /terminal list | /terminal add <name> <command> | /terminal run <name> | /terminal rm <name>')
      }
      reprompt()
      return
    }
    if (text.startsWith('/diff ')) {
      const parts = splitArgs(text)
      const a = parts[1]
      const b = parts[2]
      if (!a || !b) {
        console.log('Example: /diff old.txt new.txt')
        reprompt()
        return
      }
      try {
        const pa = resolveExistingPathSmart(currentCwd, a, 'file', '')
        const pb = resolveExistingPathSmart(currentCwd, b, 'file', '')
        printLineDiff(readTextFile(pa), readTextFile(pb))
      } catch (err) {
        console.log(`diff error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text === '/runtime show') {
      console.log(`base_url: ${config.runtime?.baseUrl || '(default)'}`)
      console.log(`api_key:  ${maskKey(config.runtime?.apiKey || '')}`)
      console.log(`model:    ${config.runtime?.model || '(preset-based)'}`)
      reprompt()
      return
    }
    if (text === '/gateway show') {
      console.log(`base_url: ${config.runtime?.baseUrl || '(default)'}`)
      console.log(`api_key:  ${maskKey(config.runtime?.apiKey || '')}`)
      console.log(`model:    ${config.runtime?.model || '(preset-based)'}`)
      reprompt()
      return
    }
    if (text.startsWith('/runtime set ')) {
      const parts = splitArgs(text)
      const baseUrl = parts[2] || ''
      const apiKey = parts[3] || ''
      const model = parts[4] || ''
      if (!baseUrl || !apiKey || !model) {
        console.log('Example: /runtime set https://your-base-url/v1/chat/completions your-api-key your-model-id')
        reprompt()
        return
      }
      config.runtime = config.runtime || { baseUrl: '', apiKey: '', model: '' }
      config.runtime.baseUrl = baseUrl
      config.runtime.apiKey = apiKey
      config.runtime.model = model
      saveAppConfig(config)
      console.log('Custom runtime saved.')
      reprompt()
      return
    }
    if (text.startsWith('/gateway set ')) {
      const parts = splitArgs(text)
      const baseUrl = parts[2] || ''
      const apiKey = parts[3] || ''
      const model = parts[4] || ''
      if (!baseUrl || !apiKey || !model) {
        console.log('Example: /gateway set https://your-base-url/v1/chat/completions your-api-key your-model-id')
        reprompt()
        return
      }
      config.runtime = config.runtime || { baseUrl: '', apiKey: '', model: '' }
      config.runtime.baseUrl = baseUrl
      config.runtime.apiKey = apiKey
      config.runtime.model = model
      saveAppConfig(config)
      console.log('Gateway saved.')
      reprompt()
      return
    }
    if (text === '/runtime clear') {
      config.runtime = { baseUrl: '', apiKey: '', model: '' }
      saveAppConfig(config)
      console.log('Custom runtime cleared.')
      reprompt()
      return
    }
    if (text === '/gateway clear') {
      config.runtime = { baseUrl: '', apiKey: '', model: '' }
      saveAppConfig(config)
      console.log('Gateway cleared.')
      reprompt()
      return
    }
    if (text === '/auth ok' || text === '/login ok' || text === '/login success') {
      config.authVerified = true
      config.requestCountWithoutLogin = 0
      saveAppConfig(config)
      console.log('Login successful.')
      reprompt()
      return
    }
    if (text === '/auth logout') {
      config.authVerified = false
      config.requestCountWithoutLogin = 0
      saveAppConfig(config)
      console.log('Login state cleared.')
      reprompt()
      return
    }
    if (text === '/apikey list') {
      console.log(`active_runtime_key: ${maskKey(getActiveApiKey())}`)
      console.log(`openrouter: ${maskKey(config.userApiKeys?.openrouter || env.OPENROUTER_API_KEY || DEFAULT_BUNDLED_OPENROUTER_API_KEY)}`)
      console.log(`gemini: ${maskKey(config.userApiKeys?.gemini || env.GEMINI_API_KEY || DEFAULT_BUNDLED_GEMINI_API_KEY)}`)
      console.log(`groq: ${maskKey(config.userApiKeys?.groq || env.GROQ_API_KEY || DEFAULT_BUNDLED_GROQ_API_KEY)}`)
      console.log(`openai: ${maskKey(config.userApiKeys?.openai || env.OPENAI_API_KEY)}`)
      console.log(
        `anthropic: ${maskKey(config.userApiKeys?.anthropic || env.ANTHROPIC_API_KEY)}`
      )
      reprompt()
      return
    }
    if (text.startsWith('/apikey set ')) {
      const parts = splitArgs(text)
      const provider = (parts[2] || '').toLowerCase()
      const key = parts.slice(3).join(' ').trim()
      if (!['openrouter', 'gemini', 'groq', 'openai', 'anthropic'].includes(provider) || !key) {
        console.log('Example: /apikey set openrouter sk-or-xxx | /apikey set gemini AQ.xxx')
        reprompt()
        return
      }
      config.userApiKeys = config.userApiKeys || {}
      config.userApiKeys[provider] = key
      saveAppConfig(config)
      console.log(`Saved ${provider} key.`)
      reprompt()
      return
    }
    if (text.startsWith('/apikey clear ')) {
      const parts = splitArgs(text)
      const provider = (parts[2] || '').toLowerCase()
      if (!['openrouter', 'gemini', 'groq', 'openai', 'anthropic'].includes(provider)) {
        console.log('Example: /apikey clear openrouter')
        reprompt()
        return
      }
      config.userApiKeys = config.userApiKeys || {}
      config.userApiKeys[provider] = ''
      saveAppConfig(config)
      console.log(`Cleared ${provider} key.`)
      reprompt()
      return
    }
    if (text === '/pwd') {
      console.log(currentCwd)
      reprompt()
      return
    }
    if (text === '/where') {
      console.log(currentCwd)
      reprompt()
      return
    }
    if (text.startsWith('/cd ')) {
      const p = text.replace('/cd ', '').trim()
      try {
        const target = resolveExistingPathSmart(currentCwd, p, 'dir', '')
        currentCwd = target
        lastResolvedPath = ''
        console.log(`CWD changed.`)
      } catch {
        console.log('Directory not found.')
      }
      reprompt()
      return
    }
    if (text === '/clear') {
      console.clear()
      renderPanel(current)
      reprompt()
      return
    }
    if (text === '/update' || text.startsWith('/update ')) {
      const parts = splitArgs(text)
      const sub = (parts[1] || '').toLowerCase()

      if (sub === 'status') {
        const gitRoot = findGitRepoRoot(path.dirname(scriptPath))
        console.log(JSON.stringify({
          version: CLI_VERSION,
          updateSource: config.updateSource || 'github',
          githubRepo: config.githubRepo || env.OLEKSANDRAI_GITHUB_REPO || '(not set)',
          githubBranch: config.githubBranch || env.OLEKSANDRAI_GITHUB_BRANCH || DEFAULT_GITHUB_BRANCH,
          autoUpdate: !!config.autoUpdate,
          localGitRoot: gitRoot || '(none)',
          updateManifestUrl: config.updateManifestUrl || DEFAULT_UPDATE_MANIFEST_URL
        }, null, 2))
        reprompt()
        return
      }

      if (sub === 'repo') {
        const repoArg = (parts[2] || '').trim()
        const branchArg = (parts[3] || '').trim()
        if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoArg)) {
          console.log('Usage: /update repo <owner/repo> [branch]')
          reprompt()
          return
        }
        config.githubRepo = repoArg
        if (branchArg) config.githubBranch = branchArg
        config.updateSource = 'github'
        saveAppConfig(config)
        console.log(`GitHub update repo saved: ${config.githubRepo} (branch: ${config.githubBranch || 'main'})`)
        reprompt()
        return
      }

      if (sub === 'git') {
        const gitRoot = findGitRepoRoot(path.dirname(scriptPath))
        if (!gitRoot) {
          console.log('Not inside a local git repository.')
          reprompt()
          return
        }
        try {
          const branch = String(
            config.githubBranch || env.OLEKSANDRAI_GITHUB_BRANCH || DEFAULT_GITHUB_BRANCH
          ).trim()
          const res = await updateViaLocalGit(gitRoot, branch)
          if (res.updated) {
            console.log(`Updated via git (${res.commit || res.latestVersion}). Restarting...`)
            restartSelf(scriptPath, args)
            return
          }
          console.log('Git repository is already up to date.')
        } catch (err) {
          console.log(`Git update error: ${err.message}`)
        }
        reprompt()
        return
      }

      if (sub === 'rollback') {
        const backupPath = `${scriptPath}.bak`
        if (!fs.existsSync(backupPath)) {
          console.log('No backup found for rollback.')
          reprompt()
          return
        }
        try {
          fs.copyFileSync(backupPath, scriptPath)
          console.log('Rolled back to previous backup. Restarting...')
          restartSelf(scriptPath, args)
          return
        } catch (err) {
          console.log(`Rollback error: ${err.message}`)
        }
        reprompt()
        return
      }

      console.log('Checking update...')
      try {
        const update = await checkAndUpdateCLI({
          config,
          env,
          scriptPath,
          force: true
        })
        if (update.updated) {
          console.log(`Updated to ${update.latestVersion} (source: ${update.source || 'unknown'}). Restarting...`)
          restartSelf(scriptPath, args)
          return
        }
        console.log(`No updates. (source: ${update.source || update.skipped || 'none'})`)
      } catch (err) {
        console.log(`Update error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text === '/system reset') {
      systemPrompt = DEFAULT_SYSTEM_PROMPT
      console.log('System prompt reset.')
      reprompt()
      return
    }
    if (text.startsWith('/system ')) {
      systemPrompt = text.replace('/system ', '').trim() || DEFAULT_SYSTEM_PROMPT
      console.log('System prompt updated.')
      reprompt()
      return
    }
    if (text.startsWith('/login')) {
      const parts = splitArgs(text)
      const methodRaw = (parts[1] || '').toLowerCase()
      const modeRaw = (parts[2] || '').toLowerCase()
      const method = methodRaw === 'google' || methodRaw === 'email' ? methodRaw : ''
      const mode = modeRaw === 'signin' || modeRaw === 'register' ? modeRaw : ''
      if (!methodRaw && !modeRaw) {
        console.log('Examples: /login google signin, /login email register')
      }
      try {
        const url = openLoginMethod(method, mode, env)
        console.log(`Opened: ${url}`)
        if (!config.authVerified) {
          console.log('After login in browser, run: /login ok')
        } else {
          console.log('Login successful.')
        }
      } catch (err) {
        console.log(`Open browser error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/pc ')) {
      const cmd = text.replace('/pc ', '').trim()
      if (!cmd) {
        console.log('Example: /pc dir')
        reprompt()
        return
      }
      try {
        const { stdout, stderr } = await execAsync(cmd, {
          cwd: currentCwd,
          timeout: 30000,
          windowsHide: true
        })
        console.log([stdout, stderr].filter(Boolean).join('\n').trim() || '[no output]')
      } catch (err) {
        console.log(
          [err.stdout, err.stderr, err.message].filter(Boolean).join('\n').trim() ||
            'Command failed.'
        )
      }
      reprompt()
      return
    }
    if (text === '/web') {
      try {
        const activeModelId = getActiveModelId(MODEL_PRESETS[current].model)
        const webDir = ensureWebChatFiles({
          config,
          cliVersion: CLI_VERSION,
          endpoint: getActiveEndpoint(),
          apiKey: getActiveApiKey(),
          model: activeModelId,
          modelLabel: MODEL_PRESETS[current].label,
          systemPrompt: buildSystemPrompt(systemPrompt, config),
          manifestUrl: config.updateManifestUrl || DEFAULT_UPDATE_MANIFEST_URL
        })
        const url = startWebChatServer(webDir)
        const opened = openPathOrUrl(url, currentCwd)
        console.log(`Web chat opened: ${opened}`)
      } catch (err) {
        console.log(`web error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/open ')) {
      const target = text.replace('/open ', '').trim()
      try {
        const opened = openPathOrUrl(target, currentCwd)
        console.log(`Opened: ${opened}`)
      } catch (err) {
        console.log(`open error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/ls')) {
      const parts = splitArgs(text)
      let target = currentCwd
      try {
        if (parts[1]) {
          target = resolveExistingPathSmart(currentCwd, parts[1], 'dir', '')
        }
        const entries = fs.readdirSync(target, { withFileTypes: true })
        if (!entries.length) {
          console.log('[empty]')
        } else {
          for (const e of entries) {
            console.log(`${e.isDirectory() ? '[D]' : '[F]'} ${e.name}`)
          }
        }
      } catch (err) {
        console.log(`ls error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/tree')) {
      const parts = splitArgs(text)
      try {
        const root = parts[1]
          ? resolveExistingPathSmart(currentCwd, parts[1], 'dir', '')
          : currentCwd
        printTree(root, 0, 4)
      } catch (err) {
        console.log(`tree error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/find ')) {
      const parts = splitArgs(text)
      const query = (parts[1] || '').trim()
      if (!query) {
        console.log('Example: /find package.json')
        reprompt()
        return
      }
      const hits = walkFind(
        currentCwd,
        (name) => name.toLowerCase().includes(query.toLowerCase()),
        20
      )
      if (!hits.length) {
        console.log('No matches.')
      } else {
        hits.forEach((h) => console.log(h))
      }
      reprompt()
      return
    }
    if (text.startsWith('/read ')) {
      const parts = splitArgs(text)
      const p = parts[1]
      if (!p) {
        console.log('Example: /read notes.txt')
        reprompt()
        return
      }
      let target = ''
      try {
        target = resolveExistingPathSmart(currentCwd, p, 'file', lastResolvedPath)
        const content = readTextFile(target)
        lastResolvedPath = target
        console.log(content || '[empty file]')
      } catch (err) {
        console.log(`read error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/new ')) {
      const parts = splitArgs(text)
      const p = parts[1]
      const content = parts.slice(2).join(' ')
      if (!p) {
        console.log('Example: /new notes.txt "hello"')
        reprompt()
        return
      }
      const target = resolveUserPath(currentCwd, p)
      try {
        const oldContent = fs.existsSync(target) ? readTextFile(target) : ''
        writeTextFile(target, content)
        lastResolvedPath = target
        console.log('File created.')
        printLineDiff(oldContent, content)
      } catch (err) {
        console.log(`new error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/touch ')) {
      const parts = splitArgs(text)
      const p = parts[1]
      if (!p) {
        console.log('Example: /touch script.py')
        reprompt()
        return
      }
      const target = resolveUserPath(currentCwd, p)
      try {
        const oldContent = fs.existsSync(target) ? readTextFile(target) : ''
        if (!fs.existsSync(target)) writeTextFile(target, '')
        lastResolvedPath = target
        console.log('File ready.')
        printLineDiff(oldContent, fs.existsSync(target) ? readTextFile(target) : '')
      } catch (err) {
        console.log(`touch error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/write ')) {
      const parts = splitArgs(text)
      const p = parts[1]
      const content = parts.slice(2).join(' ')
      if (!p || !parts[2]) {
        console.log('Example: /write notes.txt "new text"')
        reprompt()
        return
      }
      let target = ''
      try {
        target = resolveWritableFilePath(currentCwd, p, lastResolvedPath)
        const oldContent = fs.existsSync(target) ? readTextFile(target) : ''
        writeTextFile(target, content)
        lastResolvedPath = target
        console.log('File written.')
        printLineDiff(oldContent, content)
      } catch (err) {
        console.log(`write error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/append ')) {
      const parts = splitArgs(text)
      const p = parts[1]
      const content = parts.slice(2).join(' ')
      if (!p || !parts[2]) {
        console.log('Example: /append notes.txt "next line"')
        reprompt()
        return
      }
      let target = ''
      try {
        target = resolveWritableFilePath(currentCwd, p, lastResolvedPath)
        const oldContent = fs.existsSync(target) ? readTextFile(target) : ''
        fs.mkdirSync(path.dirname(target), { recursive: true })
        fs.appendFileSync(target, content, 'utf8')
        const newContent = readTextFile(target)
        lastResolvedPath = target
        console.log('File appended.')
        printLineDiff(oldContent, newContent)
      } catch (err) {
        console.log(`append error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/replace ')) {
      const payload = text.replace('/replace ', '')
      const sep = payload.indexOf('=>')
      if (sep < 0) {
        console.log('Example: /replace notes.txt "old" => "new"')
        reprompt()
        return
      }
      const left = payload.slice(0, sep).trim()
      const right = payload.slice(sep + 2).trim()
      const leftParts = splitArgs(left)
      const p = leftParts[0]
      const from = leftParts.slice(1).join(' ')
      const to = right.replace(/^["']|["']$/g, '')
      if (!p || !from) {
        console.log('Example: /replace notes.txt "old" => "new"')
        reprompt()
        return
      }
      let target = ''
      try {
        target = resolveExistingPathSmart(currentCwd, p, 'file', lastResolvedPath)
        const source = readTextFile(target)
        const next = source.split(from).join(to)
        writeTextFile(target, next)
        lastResolvedPath = target
        console.log('File updated.')
        printLineDiff(source, next)
      } catch (err) {
        console.log(`replace error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/cp ')) {
      const parts = splitArgs(text)
      const src = parts[1]
      const dst = parts[2]
      if (!src || !dst) {
        console.log('Example: /cp a.txt b.txt')
        reprompt()
        return
      }
      try {
        const source = resolveExistingPathSmart(currentCwd, src, 'file', '')
        const target = resolveUserPath(currentCwd, dst)
        fs.mkdirSync(path.dirname(target), { recursive: true })
        fs.copyFileSync(source, target)
        console.log('File copied.')
      } catch (err) {
        console.log(`cp error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/mv ')) {
      const parts = splitArgs(text)
      const src = parts[1]
      const dst = parts[2]
      if (!src || !dst) {
        console.log('Example: /mv a.txt b.txt')
        reprompt()
        return
      }
      try {
        const source = resolveExistingPathSmart(currentCwd, src, 'file', '')
        const target = resolveUserPath(currentCwd, dst)
        fs.mkdirSync(path.dirname(target), { recursive: true })
        fs.renameSync(source, target)
        console.log('File moved.')
      } catch (err) {
        console.log(`mv error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/rm ')) {
      const parts = splitArgs(text)
      const p = parts[1]
      if (!p) {
        console.log('Example: /rm file.txt')
        reprompt()
        return
      }
      try {
        const target = resolveExistingPathSmart(currentCwd, p, 'file', '')
        fs.unlinkSync(target)
        if (lastResolvedPath === target) lastResolvedPath = ''
        console.log(color('Removed file.', ANSI.red))
      } catch (err) {
        console.log(`rm error: ${err.message}`)
      }
      reprompt()
      return
    }
    if (text.startsWith('/mkdir ')) {
      const parts = splitArgs(text)
      const p = parts[1]
      if (!p) {
        console.log('Example: /mkdir logs')
        reprompt()
        return
      }
      const target = resolveUserPath(currentCwd, p)
      try {
        fs.mkdirSync(target, { recursive: true })
        lastResolvedPath = target
        console.log('Directory created.')
      } catch (err) {
        console.log(`mkdir error: ${err.message}`)
      }
      reprompt()
      return
    }

    if (text.startsWith('/')) {
      const cmd = text.slice(1).split(/\s+/)[0].toLowerCase()
      if (ORIGINAL_COMPAT_COMMANDS.has(cmd)) {
        console.log(`Command '/${cmd}' is recognized from original CLI and mapped in compatibility mode.`)
        console.log('Use /help to see available implemented behavior in this build.')
        reprompt()
        return
      }
    }

    try {
      const maybeTerminalLocal = await tryHandleNaturalTerminalRequest(text, {
        currentCwd,
        config
      })
      if (maybeTerminalLocal !== null) {
        console.log(maybeTerminalLocal.output)
        reprompt()
        return
      }
    } catch (err) {
      console.log(`local terminal action error: ${err.message}`)
      reprompt()
      return
    }

    try {
      const maybeLocal = tryHandleNaturalFileRequest(text, {
        currentCwd,
        lastResolvedPath
      })
      if (maybeLocal !== null) {
        if (maybeLocal.lastResolvedPath) {
          lastResolvedPath = maybeLocal.lastResolvedPath
        }
        console.log(maybeLocal.output)
        reprompt()
        return
      }
    } catch (err) {
      console.log(`local action error: ${err.message}`)
      reprompt()
      return
    }

    if (handleLoginLimit(config, env)) {
      reprompt()
      return
    }
    const stopThinking = startThinkingAnimation(MODEL_PRESETS[current].label)
    try {
      const activePreset = {
        ...MODEL_PRESETS[current],
        model: getActiveModelId(MODEL_PRESETS[current].model)
      }
      const out = await executeChatModel({
        config,
        env,
        preset: activePreset,
        prompt: text,
        systemPrompt: buildSystemPrompt(systemPrompt, config)
      })
      stopThinking()
      if (!config.authVerified) {
        config.requestCountWithoutLogin = Number(config.requestCountWithoutLogin || 0) + 1
        saveAppConfig(config)
      }
      const plans = parseTerminalPlans(out)
      if (plans.length) {
        const planResults = await applyTerminalPlans(plans, config, currentCwd)
        saveAppConfig(config)
        console.log(`\n${out}\n`)
        console.log(planResults.join('\n\n'))
      } else {
        console.log(`\n${out}\n`)
      }
      sessionHistory.push({
        at: new Date().toISOString(),
        prompt: text,
        response: out
      })
      if (sessionHistory.length > 500) sessionHistory.splice(0, sessionHistory.length - 500)
    } catch (err) {
      stopThinking()
      console.log(`\nError: ${err.message}\n`)
    }
    reprompt()
  })

  rl.on('close', () => {
    console.log('Bye.')
    process.exit(0)
  })
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
