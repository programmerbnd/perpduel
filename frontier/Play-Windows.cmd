@echo off
setlocal DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)" >nul 2>&1
if errorlevel 1 goto neednode
node -e "const lock=require('./package-lock.json').packages; for(const name of ['ws','three']){const dir='node_modules/'+name;if(require('./'+dir+'/package.json').version!==lock[dir].version)process.exit(1)}require.resolve('ws');require.resolve('three');require('fs').accessSync('node_modules/three/build/three.module.js');require('fs').accessSync('node_modules/three/build/three.core.js')" >nul 2>&1
if not errorlevel 1 goto launch
echo Installing local dependencies...
call npm ci --omit=dev --ignore-scripts --no-fund --no-audit
if errorlevel 1 goto installfailed
:launch
set "HOST=0.0.0.0"
set "PORT=4173"
set "KEY_FILE="
set "CERT_FILE="
echo Opening http://localhost:4173 in your browser. Keep this window open to host. Press Ctrl+C to stop.
node -e "const url='http://localhost:4173';import('./server.mjs');let attempts=0;const check=async()=>{try{const response=await fetch('http://127.0.0.1:4173/health');if((await response.json()).ok){require('child_process').execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],err=>{if(err)console.log('Open '+url+' in a browser.')});return}}catch{}if(++attempts<40)setTimeout(check,250);else console.log('Open '+url+' in a browser.')};setTimeout(check,350)"
if errorlevel 1 goto serverfailed
popd
exit /b 0
:neednode
echo Install Node.js 20 or newer from https://nodejs.org/ and reopen this launcher.
goto failed
:installfailed
echo Installation failed. Check npm, internet access and whether this folder is writable.
goto failed
:serverfailed
echo Server stopped. If port 4173 is in use, close the other server and try again.
:failed
popd
pause
exit /b 1
