# OleksandrAi CLI (Terminal Agent)

## Install (global, like original CLI)

```powershell
cd C:\Users\sasun\Downloads\claude-code-main\claude-code-main\oleksandrai-cli
npm.cmd link
```

After install, you can run any of these commands:

- `oleksandrai`
- `oleksandr`
- `olek`
- `OleksandrAi`

## Auto Update (from your site)

CLI auto-checks updates from:

- `https://oleksandraicli.netlify.app/update/manifest.json`

Each install has a unique `installationId` stored in:

- `%USERPROFILE%\.oleksandrai-cli\config.json`

Manifest example:

```json
{
  "latestVersion": "1.2.0",
  "packageUrl": "https://oleksandraicli.netlify.app/releases/oleksandrai-cli-1.2.0.js",
  "sha256": "optional_sha256_hex"
}
```

## Run

```powershell
cd C:\Users\sasun\Downloads\claude-code-main\claude-code-main\oleksandrai-cli
node cli.js
```

If your key is in `..\oleksandrai-auth\.env`, it will be auto-detected.

## Commands

- `/help`
- `/models`
- `/model 3.0-pro|3.0-fast|3.0-think`
- `/system <text>`
- `/exit`
