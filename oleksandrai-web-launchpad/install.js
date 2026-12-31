const codes = document.querySelectorAll('.copy-code')
const iconButtons = document.querySelectorAll('[data-copy]')
const status = document.getElementById('copy-status')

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
