# Optional: downloads Tesseract.js into vendor/tesseract/ (gitignored) for self-hosted OCR.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$dest = Join-Path $root 'vendor\tesseract'
New-Item -ItemType Directory -Force -Path $dest | Out-Null

$base = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist'
$files = @(
  'tesseract.min.js',
  'worker.min.js',
  'tesseract-core.wasm.js'
)

foreach ($name in $files) {
  $out = Join-Path $dest $name
  Write-Host "Fetching $name ..."
  Invoke-WebRequest -Uri "$base/$name" -OutFile $out -UseBasicParsing
}

$langUrl = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/eng.traineddata.gz'
$langOut = Join-Path $dest 'eng.traineddata.gz'
Write-Host 'Fetching eng.traineddata.gz ...'
Invoke-WebRequest -Uri $langUrl -OutFile $langOut -UseBasicParsing

Write-Host "Done. OCR files are in $dest"