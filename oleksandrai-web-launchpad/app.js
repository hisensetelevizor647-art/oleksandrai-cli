const FIREBASE_CONFIG = {
  apiKey: 'REPLACE_ME',
  authDomain: 'REPLACE_ME',
  projectId: 'REPLACE_ME',
  storageBucket: 'REPLACE_ME',
  messagingSenderId: 'REPLACE_ME',
  appId: 'REPLACE_ME'
}

const KEY_STORAGE = 'oa_cli_user_api_keys_v1'
const AUTH_STORAGE = 'oa_cli_auth_session_v1'

const methodGoogle = document.getElementById('method-google')
const methodEmail = document.getElementById('method-email')
const googlePane = document.getElementById('google-pane')
const emailPane = document.getElementById('email-pane')

const tabSignin = document.getElementById('tab-signin')
const tabRegister = document.getElementById('tab-register')
const signinForm = document.getElementById('signin-form')
const registerForm = document.getElementById('register-form')

const authStatus = document.getElementById('auth-status')
const authSession = document.getElementById('auth-session')

const copyMainInstall = document.getElementById('copy-main-install')
const copyButtons = document.querySelectorAll('[data-copy]')

const kGroq = document.getElementById('k-groq')
const kOpenai = document.getElementById('k-openai')
const kAnthropic = document.getElementById('k-anthropic')
const kGemini = document.getElementById('k-gemini')
const saveKeysBtn = document.getElementById('save-keys')
const exportEnvBtn = document.getElementById('export-env')
const envOutput = document.getElementById('env-output')

const googleLoginBtn = document.getElementById('google-login-btn')

let auth = null

function setStatus(text, isError = false) {
  authStatus.textContent = text
  authStatus.style.color = isError ? '#d2173f' : '#3b4257'
}

function setMethod(method) {
  const isGoogle = method === 'google'
  methodGoogle.classList.toggle('active', isGoogle)
  methodEmail.classList.toggle('active', !isGoogle)
  googlePane.classList.toggle('hidden', !isGoogle)
  emailPane.classList.toggle('hidden', isGoogle)
}

function setAuthTab(tab) {
  const isSignin = tab === 'signin'
  tabSignin.classList.toggle('active', isSignin)
  tabRegister.classList.toggle('active', !isSignin)
  signinForm.classList.toggle('active', isSignin)
  registerForm.classList.toggle('active', !isSignin)
}

function applyQueryDefaults() {
  const params = new URLSearchParams(window.location.search)
  const method = (params.get('method') || '').toLowerCase()
  const mode = (params.get('mode') || '').toLowerCase()
  if (method === 'email') setMethod('email')
  if (method === 'google') setMethod('google')
  if (mode === 'register') setAuthTab('register')
  if (mode === 'signin' || mode === 'login') setAuthTab('signin')
}

function saveSession(user) {
  localStorage.setItem(
    AUTH_STORAGE,
    JSON.stringify({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName || '',
      providerData: user.providerData || []
    })
  )
  authSession.classList.remove('hidden')
  authSession.textContent = JSON.stringify(JSON.parse(localStorage.getItem(AUTH_STORAGE)), null, 2)
}

function initCopyButtons() {
  copyMainInstall.addEventListener('click', async () => {
    const cmd = document.getElementById('cmd-unix').textContent.trim()
    await navigator.clipboard.writeText(cmd)
    copyMainInstall.textContent = 'Copied'
    setTimeout(() => (copyMainInstall.textContent = 'Copy Install Command'), 1200)
  })

  copyButtons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const target = document.querySelector(btn.dataset.copy)
      if (!target) return
      await navigator.clipboard.writeText(target.textContent.trim())
      const label = btn.textContent
      btn.textContent = 'Copied'
      setTimeout(() => (btn.textContent = label), 1000)
    })
  })
}

function loadKeys() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY_STORAGE) || '{}')
    kGroq.value = parsed.GROQ_API_KEY || ''
    kOpenai.value = parsed.OPENAI_API_KEY || ''
    kAnthropic.value = parsed.ANTHROPIC_API_KEY || ''
    kGemini.value = parsed.GEMINI_API_KEY || ''
  } catch {
    // ignore
  }
}

function saveKeys() {
  const payload = {
    GROQ_API_KEY: kGroq.value.trim(),
    OPENAI_API_KEY: kOpenai.value.trim(),
    ANTHROPIC_API_KEY: kAnthropic.value.trim(),
    GEMINI_API_KEY: kGemini.value.trim()
  }
  localStorage.setItem(KEY_STORAGE, JSON.stringify(payload))
  setStatus('API keys saved in browser storage.')
}

function exportEnv() {
  const payload = {
    GROQ_API_KEY: kGroq.value.trim(),
    OPENAI_API_KEY: kOpenai.value.trim(),
    ANTHROPIC_API_KEY: kAnthropic.value.trim(),
    GEMINI_API_KEY: kGemini.value.trim()
  }
  const lines = Object.entries(payload)
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => `${k}=${v}`)
  envOutput.classList.remove('hidden')
  envOutput.textContent = lines.length ? lines.join('\n') : '# no keys set'
}

function initFirebase() {
  const hasConfig = Object.values(FIREBASE_CONFIG).every((v) => v && v !== 'REPLACE_ME')
  if (!hasConfig) {
    setStatus('Firebase config not set. Replace FIREBASE_CONFIG in app.js', true)
    googleLoginBtn.disabled = true
    return
  }

  if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG)
  auth = firebase.auth()
  const provider = new firebase.auth.GoogleAuthProvider()

  googleLoginBtn.addEventListener('click', async () => {
    setStatus('Google sign-in...')
    try {
      const result = await auth.signInWithPopup(provider)
      saveSession(result.user)
      setStatus('Logged in with Google.')
    } catch (e) {
      try {
        await auth.signInWithRedirect(provider)
      } catch (redirectError) {
        setStatus(redirectError.message || 'Google login failed.', true)
      }
    }
  })

  auth.getRedirectResult()
    .then((result) => {
      if (result?.user) {
        saveSession(result.user)
        setStatus('Logged in with Google.')
      }
    })
    .catch((e) => setStatus(e.message || 'Redirect login error.', true))

  auth.onAuthStateChanged((user) => {
    if (user) saveSession(user)
  })

  signinForm.addEventListener('submit', async (e) => {
    e.preventDefault()
    const fd = new FormData(signinForm)
    const email = String(fd.get('email') || '').trim()
    const password = String(fd.get('password') || '')
    try {
      const r = await auth.signInWithEmailAndPassword(email, password)
      saveSession(r.user)
      setStatus('Signed in.')
    } catch (err) {
      setStatus(err.message || 'Sign in failed.', true)
    }
  })

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault()
    const fd = new FormData(registerForm)
    const name = String(fd.get('name') || '').trim()
    const email = String(fd.get('email') || '').trim()
    const password = String(fd.get('password') || '')
    try {
      const r = await auth.createUserWithEmailAndPassword(email, password)
      if (name) await r.user.updateProfile({ displayName: name })
      saveSession(r.user)
      setStatus('Account created.')
    } catch (err) {
      setStatus(err.message || 'Register failed.', true)
    }
  })
}

methodGoogle.addEventListener('click', () => setMethod('google'))
methodEmail.addEventListener('click', () => setMethod('email'))
tabSignin.addEventListener('click', () => setAuthTab('signin'))
tabRegister.addEventListener('click', () => setAuthTab('register'))
saveKeysBtn.addEventListener('click', saveKeys)
exportEnvBtn.addEventListener('click', exportEnv)

initCopyButtons()
loadKeys()
initFirebase()
setMethod('google')
setAuthTab('signin')
applyQueryDefaults()
