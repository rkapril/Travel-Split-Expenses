param([switch]$NoBrowser, [int]$Port = 8766)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path $PSScriptRoot).Path
$rootPrefix = $root.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)

function Test-BenignClientDisconnect([string]$Message) {
  if ([string]::IsNullOrWhiteSpace($Message)) { return $true }
  $m = $Message.ToLower()
  return $m -match 'aborted|forcibly closed|connection reset|transport connection|failed to respond|did not properly respond|connected party|network stream|nonsocket|broken pipe|interrupted'
}

function Send-Response($Stream, [int]$StatusCode, [string]$StatusText, [string]$ContentType, [byte[]]$Body) {
  $headerText = "HTTP/1.1 $StatusCode $StatusText`r`nContent-Type: $ContentType`r`nContent-Length: $($Body.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
  $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headerText)
  $Stream.Write($headerBytes, 0, $headerBytes.Length)
  if ($Body.Length -gt 0) { $Stream.Write($Body, 0, $Body.Length) }
  $Stream.Flush()
}

try {
  $listener.Start()
  $port = $listener.LocalEndpoint.Port
  $url = "http://127.0.0.1:$port/"
  if (-not $NoBrowser) { Start-Process $url }
  Write-Host "RoamLedger is running at $url"
  Write-Host "Bookmark this URL — your data is stored under this address in the browser."
  Write-Host "Ignore odd Windows messages below; the app is fine if the page loads."
  Write-Host "Close this window to stop the server."
  while ($true) {
    $client = $listener.AcceptTcpClient()
    $stream = $null
  $quiet = $false
  try {
      $stream = $client.GetStream()
      $stream.ReadTimeout = 15000
      $memory = [System.IO.MemoryStream]::new()
      $buffer = New-Object byte[] 4096
      $headerEnd = -1
      while ($headerEnd -lt 0) {
        try {
          $read = $stream.Read($buffer, 0, $buffer.Length)
        } catch {
          if (Test-BenignClientDisconnect $_.Exception.Message) { $quiet = $true; break }
          throw
        }
        if ($read -le 0) { $quiet = $true; break }
        $memory.Write($buffer, 0, $read)
        $raw = [System.Text.Encoding]::ASCII.GetString($memory.ToArray())
        $headerEnd = $raw.IndexOf("`r`n`r`n", [System.StringComparison]::Ordinal)
        if ($memory.Length -gt 32768) { throw 'Request headers are too large.' }
      }
      if ($quiet -or $headerEnd -lt 0) { continue }
      $requestLine = ([System.Text.Encoding]::ASCII.GetString($memory.ToArray()).Substring(0, $headerEnd) -split "`r?`n", 2)[0]
      if ($requestLine -notmatch '^(GET|HEAD) ([^ ]+) HTTP/1\.[01]$') { continue }
      $method = $Matches[1]
      $target = $Matches[2]
      $uri = [System.Uri]::new("http://127.0.0.1" + $target)
      $relative = [System.Uri]::UnescapeDataString($uri.AbsolutePath.TrimStart('/'))
      if ([string]::IsNullOrWhiteSpace($relative)) { $relative = 'index.html' }
      $file = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($root, $relative))
      if (-not $file.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $file -PathType Leaf)) {
        $body = [System.Text.Encoding]::UTF8.GetBytes('Not found')
        Send-Response $stream 404 'Not Found' 'text/plain; charset=utf-8' $body
      } else {
        $body = [System.IO.File]::ReadAllBytes($file)
        $ext = [System.IO.Path]::GetExtension($file).ToLower()
        $contentType = switch ($ext) {
          '.html' { 'text/html; charset=utf-8' }
          '.css' { 'text/css; charset=utf-8' }
          '.js' { 'text/javascript; charset=utf-8' }
          '.webmanifest' { 'application/manifest+json; charset=utf-8' }
          '.wasm' { 'application/wasm' }
          default { 'application/octet-stream' }
        }
        if ($method -eq 'HEAD') { $body = [byte[]]@() }
        Send-Response $stream 200 'OK' $contentType $body
      }
    } catch {
      $message = $_.Exception.Message
      if (-not (Test-BenignClientDisconnect $message)) {
        Write-Warning "Request failed: $message"
        if ($null -ne $stream) {
          try { $body = [System.Text.Encoding]::UTF8.GetBytes('RoamLedger server error'); Send-Response $stream 500 'Internal Server Error' 'text/plain; charset=utf-8' $body } catch { }
        }
      }
    } finally {
      if ($null -ne $stream) { $stream.Dispose() }
      $client.Close()
    }
  }
} finally {
  $listener.Stop()
}