# OleksandrAi Web Launchpad

Deploy this folder as a static Netlify site (`oleksandraicli.netlify.app`).

## Public GitHub Setup (No Exposed Keys)

1. Replace `hisensetelevizor647-art/oleksandrai-cli` in:
   - `index.html`
   - `install.ps1`
   - `install.sh`
2. Ensure `.env` is ignored by `.gitignore` (never commit real API keys).
3. Push the repo to GitHub and upload `releases/oleksandrai-cli.js` + `update/manifest.json` to your GitHub Release (or keep them in `releases/` and `update/`).
4. Users set their own API keys locally using:
   - `/apikey set openrouter <YOUR_KEY>`
   - `/apikey set gemini <YOUR_KEY>`

## Install commands

- macOS/Linux:
  - `curl -fsSL https://raw.githubusercontent.com/hisensetelevizor647-art/oleksandrai-cli/main/oleksandrai-web-launchpad/install.sh | bash`
- Windows PowerShell:
  - `iwr https://raw.githubusercontent.com/hisensetelevizor647-art/oleksandrai-cli/main/oleksandrai-web-launchpad/install.ps1 -UseBasicParsing | iex`
