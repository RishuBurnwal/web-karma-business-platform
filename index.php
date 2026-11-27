<?php
/**
 * WebKarma live bridge (SiteGround shared hosting)
 * Reverse-proxies the public domain to the local Node.js runtime
 * listening on 127.0.0.1:3000, because shared hosting has no .htaccess
 * mod_proxy and Node can only bind to loopback here.
 */
set_time_limit(0);

$backend = 'http://127.0.0.1:31880';
$uri     = $_SERVER['REQUEST_URI'] ?? '/';
$method  = $_SERVER['REQUEST_METHOD'] ?? 'GET';

$headers = [];
foreach (getallheaders() as $name => $value) {
    if (strtolower($name) === 'connection') continue;
    $headers[] = $name . ': ' . $value;
}
$proto = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$headers[] = 'X-Forwarded-Proto: ' . $proto;

$ch = curl_init($backend . $uri);
curl_setopt_array($ch, [
    CURLOPT_CUSTOMREQUEST  => $method,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HEADER         => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT        => 600,
    CURLOPT_HTTPHEADER     => $headers,
]);

$body = file_get_contents('php://input');
if ($method === 'POST' || $method === 'PUT' || $method === 'PATCH' || $method === 'DELETE') {
    if ($body !== false && $body !== '') {
        curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
    }
}

$resp = curl_exec($ch);
if ($resp === false) {
    http_response_code(502);
    header('Content-Type: text/plain; charset=utf-8');
    echo '502 Bad Gateway - WebKarma runtime is not running.';
    return;
}

$code    = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
$hsize   = (int) curl_getinfo($ch, CURLINFO_HEADER_SIZE);
$htext   = substr($resp, 0, $hsize);
$content = substr($resp, $hsize);
curl_close($ch);

if ($code > 0) {
    http_response_code($code);
}
foreach (preg_split('/\r?\n/', $htext) as $line) {
    if ($line === '' || preg_match('/^HTTP\//i', $line)) continue;
    $p = strpos($line, ':');
    if ($p === false) continue;
    $name  = trim(substr($line, 0, $p));
    $value = trim(substr($line, $p + 1));
    $low   = strtolower($name);
    if (in_array($low, ['transfer-encoding', 'connection', 'keep-alive', 'content-length'], true)) continue;
    if ($low === 'content-encoding' && $content === '') continue;
    header($name . ': ' . $value, false);
}
header('Cache-Control: private, no-store, no-cache, must-revalidate', true);
header('X-Accel-Expires: 0', true);
echo $content;
