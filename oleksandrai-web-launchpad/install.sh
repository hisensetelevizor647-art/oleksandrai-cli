#!/usr/bin/env bash
set -euo pipefail

# Set your public GitHub repo (owner/repo) here
GITHUB_REPO="${OLEKSANDRAI_GITHUB_REPO:-hisensetelevizor647-art/oleksandrai-cli}"
GITHUB_BRANCH="${OLEKSANDRAI_GITHUB_BRANCH:-main}"

INSTALL_DIR="${HOME}/.oleksandrai-cli-bin"
BIN_DIR="${HOME}/.local/bin"
CLI_FILE="${INSTALL_DIR}/oleksandrai.js"

mkdir -p "${INSTALL_DIR}" "${BIN_DIR}"

download_ok=0
for url in \
  "https://github.com/${GITHUB_REPO}/releases/latest/download/oleksandrai-cli.js" \
  "https://raw.githubusercontent.com/${GITHUB_REPO}/${GITHUB_BRANCH}/oleksandrai-web-launchpad/releases/oleksandrai-cli.js" \
  "https://oleksandraicli.netlify.app/releases/oleksandrai-cli.js"
do
  if [[ "${url}" == *"hisensetelevizor647-art/oleksandrai-cli"* ]]; then
    continue
  fi
  echo "Downloading from ${url} ..."
  if curl -fsSL "${url}" -o "${CLI_FILE}"; then
    download_ok=1
    break
  fi
done

if [[ "${download_ok}" -eq 0 ]]; then
  curl -fsSL "https://oleksandraicli.netlify.app/releases/oleksandrai-cli.js" -o "${CLI_FILE}"
fi

chmod +x "${CLI_FILE}"

PKG_JSON="${INSTALL_DIR}/package.json"
if [[ ! -f "${PKG_JSON}" ]]; then
  echo '{"type":"module"}' > "${PKG_JSON}"
fi

ENV_FILE="${INSTALL_DIR}/.env"
if [[ ! -f "${ENV_FILE}" ]]; then
  cat > "${ENV_FILE}" <<EOF
# Add your personal API keys locally (never commit this file to GitHub)
OPENROUTER_API_KEY=
OPENROUTER_ENDPOINT=https://openrouter.ai/api/v1/chat/completions
GEMINI_API_KEY=
GEMINI_MODEL=gemini-helium
OLEKSANDRAI_MODEL_40_ULTRA=gemini-helium
OLEKSANDRAI_MODEL_40_PRO=recursive/flint-v1.1:free
OLEKSANDRAI_MODEL_40_FAST=prime-intellect/intellect-4:free
GROQ_API_KEY=
GROQ_CHAT_ENDPOINT=https://api.groq.com/openai/v1/chat/completions
OLEKSANDRAI_GITHUB_REPO=${GITHUB_REPO}
OLEKSANDRAI_GITHUB_BRANCH=${GITHUB_BRANCH}
EOF
fi

cat > "${BIN_DIR}/oleksandrai" <<'EOF'
#!/usr/bin/env bash
node "${HOME}/.oleksandrai-cli-bin/oleksandrai.js" "$@"
EOF
chmod +x "${BIN_DIR}/oleksandrai"

for alias in oleksandr olek OleksandrAi; do
  cp "${BIN_DIR}/oleksandrai" "${BIN_DIR}/${alias}"
done

echo
echo "Installed OleksandrAi CLI (v1.8.2)."
echo "Set your API keys locally inside CLI:"
echo "  /apikey set openrouter <YOUR_KEY>"
echo "  /apikey set gemini <YOUR_KEY>"
echo "If command is not found, add this to your shell profile:"
echo "export PATH=\"\$HOME/.local/bin:\$PATH\""
echo
echo "Run:"
echo "  oleksandrai"
