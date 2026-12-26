Set-Location $PSScriptRoot
$env:NODE_OPTIONS = "--dns-result-order=ipv4first"

Write-Host "1/3 Installing @prisma/client & prisma..." -ForegroundColor Cyan
npm install
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "2/3 Generating Prisma Client for Neon PostgreSQL..." -ForegroundColor Cyan
npx prisma generate
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "3/3 Starting Placement Portal Website on http://localhost:3000 (IPv4 preferred)..." -ForegroundColor Cyan
npm start
