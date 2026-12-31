const codes = document.querySelectorAll('.copy-code')
const iconButtons = document.querySelectorAll('[data-copy]')
const status = document.getElementById('copy-status')
const versionEl = document.getElementById('cli-version')

const GITHUB_REPO = 'hisensetelevizor647-art/oleksandrai-cli'

async function loadLatestVersion() {
  if (!versionEl) return
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store'
    })
    if (res.ok) {
      const data = await res.json()
      const tag = String(data?.tag_name || '').trim()
      if (tag) {
        versionEl.textContent = tag.startsWith('v') ? tag : `v${tag}`
        return
      }
    }
  } catch {
    // Fallback to local manifest below
  }
  try {
    const res = await fetch('/update/manifest.json', { cache: 'no-store' })
    if (res.ok) {
      const data = await res.json()
      const ver = String(data?.latestVersion || '').trim()
      if (ver) versionEl.textContent = ver.startsWith('v') ? ver : `v${ver}`
    }
  } catch {
    // Keep existing fallback text
  }
}

loadLatestVersion()

codes.forEach((el) => {
  el.addEventListener('click', async () => {
    const text = el.textContent.trim()
    try {
      await navigator.clipboard.writeText(text)
      status.textContent = 'Command copied.'
    } catch {
      status.textContent = 'Copy failed. Select text manually.'
    }
  })
})

iconButtons.forEach((btn) => {
  btn.addEventListener('click', async () => {
    const target = document.querySelector(btn.dataset.copy)
    if (!target) return
    try {
      await navigator.clipboard.writeText(target.textContent.trim())
      status.textContent = 'Command copied.'
    } catch {
      status.textContent = 'Copy failed. Select text manually.'
    }
  })
})
