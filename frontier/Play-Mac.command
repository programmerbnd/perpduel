#!/bin/bash
# Finder may not include Homebrew or a user-local Node installation in PATH.
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$HOME/.local/bin"
if ! command -v node >/dev/null && [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
  . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi
fail() {
  printf '\n%s\n' "$1"
  read -r -p 'Press Return to close.' _
  exit 1
}
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' 2>/dev/null ||
  fail 'Install Node.js 20 or newer from https://nodejs.org/ and reopen this launcher.'
if ! node -e 'const lock=require("./package-lock.json").packages; for(const name of ["ws","three"]){const dir="node_modules/"+name;if(require("./"+dir+"/package.json").version!==lock[dir].version)process.exit(1)}require.resolve("ws");require.resolve("three");require("fs").accessSync("node_modules/three/build/three.module.js");require("fs").accessSync("node_modules/three/build/three.core.js")' 2>/dev/null; then
  echo 'Installing local dependencies...'
  npm ci --omit=dev --ignore-scripts --no-fund --no-audit ||
    fail 'Installation failed. Check npm, internet access and whether this folder is writable.'
fi
export PORT=4173 HOST=0.0.0.0
unset KEY_FILE CERT_FILE
echo 'Opening http://localhost:4173 in your browser. Keep this window open to host. Press Control+C to stop.'
node -e '
  const url="http://localhost:4173";
  import("./server.mjs");
  let attempts=0;
  const check=async()=>{
    try {
      const response=await fetch("http://127.0.0.1:4173/health");
      if((await response.json()).ok){
        require("child_process").execFile("/usr/bin/open",[url],err=>{if(err)console.log("Open "+url+" in a browser.")});
        return;
      }
    }catch{}
    if(++attempts<40)setTimeout(check,250);
    else console.log("Open "+url+" in a browser.");
  };
  setTimeout(check,350);
' || fail 'Server stopped. If port 4173 is in use, close the other server and try again.'
