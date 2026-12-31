<?php

declare(strict_types=1);

namespace App;

/**
 * Minimal REST client for ZKTeco BioTime 8.5 (Django + DRF).
 *
 * BioTime is the *server* software, not a terminal: it already aggregates
 * every device it manages, so pulling from here avoids competing with it for
 * the terminal's single connection slot (see BioTimeSyncService).
 *
 * Auth is DRF token auth: POST /api-token-auth/ -> {"token": "..."},
 * then "Authorization: Token <token>" on every subsequent call.
 */
final class BioTimeClient
{
    private string $baseUrl;
    private string $username;
    private string $password;
    private int $timeout;
    private ?string $token = null;

    public function __construct(array $cfg)
    {
        if (empty($cfg['base_url'])) {
            throw new \RuntimeException('biotime.base_url is not set in config.php');
        }
        $this->baseUrl  = rtrim((string) $cfg['base_url'], '/');
        $this->username = (string) ($cfg['username'] ?? '');
        $this->password = (string) ($cfg['password'] ?? '');
        $this->timeout  = max(5, (int) ($cfg['timeout'] ?? 30));
    }

    /** Authenticate and cache the token for this process. */
    public function login(): string
    {
        if ($this->token !== null) {
            return $this->token;
        }

        [$status, $body] = $this->request(
            'POST',
            '/api-token-auth/',
            json_encode(['username' => $this->username, 'password' => $this->password]),
            ['Content-Type: application/json']
        );

        if ($status !== 200) {
            throw new \RuntimeException(
                "BioTime login failed (HTTP $status). Check biotime.username/password in config.php."
            );
        }

        $data = json_decode($body, true);
        if (!is_array($data) || empty($data['token'])) {
            throw new \RuntimeException('BioTime login returned no token: ' . substr($body, 0, 200));
        }

        return $this->token = (string) $data['token'];
    }

    /**
     * GET one page. Returns the decoded body.
     *
     * @param array<string,scalar> $query
     * @return array<string,mixed>
     */
    public function get(string $path, array $query = []): array
    {
        $this->login();

        $url = $path . ($query ? '?' . http_build_query($query) : '');
        [$status, $body] = $this->request('GET', $url, null, [
            'Authorization: Token ' . $this->token,
            'Accept: application/json',
        ]);

        if ($status !== 200) {
            throw new \RuntimeException("BioTime GET $path failed (HTTP $status): " . substr($body, 0, 200));
        }

        $data = json_decode($body, true);
        if (!is_array($data)) {
            throw new \RuntimeException("BioTime GET $path returned non-JSON: " . substr($body, 0, 200));
        }

        return $data;
    }

    /**
     * Walk every page of a DRF list endpoint, yielding rows as they arrive so
     * a large transaction history never has to fit in memory at once.
     *
     * BioTime versions differ on the list key ("data" vs "results"); handle both.
     *
     * @param array<string,scalar> $query
     * @return \Generator<array<string,mixed>>
     */
    public function paginate(string $path, array $query = [], int $pageSize = 500): \Generator
    {
        $page = 1;
        $seen = 0;

        do {
            $payload = $this->get($path, $query + ['page' => $page, 'page_size' => $pageSize]);

            $rows = $payload['data'] ?? $payload['results'] ?? null;
            if (!is_array($rows)) {
                throw new \RuntimeException(
                    "Unexpected BioTime response shape for $path: " . implode(',', array_keys($payload))
                );
            }

            foreach ($rows as $row) {
                $seen++;
                yield $row;
            }

            $total   = (int) ($payload['count'] ?? 0);
            $hasNext = !empty($payload['next']) || ($total > 0 && $seen < $total);
            $page++;
        } while ($rows && $hasNext);
    }

    /**
     * @return array{0:int,1:string} [http status, body]
     */
    private function request(string $method, string $path, ?string $body, array $headers): array
    {
        $ch = curl_init($this->baseUrl . $path);
        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST  => $method,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => $this->timeout,
            CURLOPT_CONNECTTIMEOUT => min(10, $this->timeout),
            CURLOPT_HTTPHEADER     => $headers,
        ]);
        if ($body !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        }

        $out    = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err    = curl_error($ch);
        // No curl_close(): a no-op (and deprecated) since PHP 8.0, and on 7.4
        // the handle is released when $ch falls out of scope here.

        if ($out === false) {
            throw new \RuntimeException("BioTime unreachable at {$this->baseUrl}: $err");
        }

        return [$status, (string) $out];
    }
}
