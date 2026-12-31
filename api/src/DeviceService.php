<?php

declare(strict_types=1);

namespace App;

use PDO;

/**
 * Multi-machine registry helper. Stores ZKTeco terminals and BioTime 8.5
 * servers in the `devices` table and builds per-device config overrides so
 * Device::connect(), SyncService::sync(), and BioTimeSyncService::sync()
 * keep working unchanged with config.php as a fallback.
 */
final class DeviceService
{
    public static function ensureTable(PDO $db): void
    {
        $db->exec(
            "CREATE TABLE IF NOT EXISTS devices (
                id             INT AUTO_INCREMENT PRIMARY KEY,
                name           VARCHAR(100) NOT NULL,
                source_type    ENUM('device','biotime') NOT NULL DEFAULT 'device',
                host           VARCHAR(255) NOT NULL,
                port           INT NOT NULL DEFAULT 4370,
                timeout        INT NOT NULL DEFAULT 30,
                username       VARCHAR(100) DEFAULT NULL,
                password       VARCHAR(255) DEFAULT NULL,
                location       VARCHAR(150) DEFAULT NULL,
                active         TINYINT(1) NOT NULL DEFAULT 1,
                last_synced_at DATETIME DEFAULT NULL,
                created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );
    }

    /**
     * Public-safe row projection (never leaks the stored BioTime password).
     */
    public static function present(array $row): array
    {
        return [
            'id'             => (int) $row['id'],
            'name'           => $row['name'],
            'source_type'    => $row['source_type'],
            'host'           => $row['host'],
            'port'           => (int) $row['port'],
            'timeout'        => (int) $row['timeout'],
            'username'       => $row['username'],
            'has_password'   => !empty($row['password']),
            'location'       => $row['location'],
            'active'         => (int) $row['active'],
            'last_synced_at' => $row['last_synced_at'],
            'created_at'     => $row['created_at'] ?? null,
        ];
    }

    public static function find(PDO $db, int $id): ?array
    {
        $stmt = $db->prepare('SELECT * FROM devices WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $id]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    /**
     * Build a config array scoped to the given `devices` row so existing
     * services (Device, SyncService, BioTimeSyncService) can consume it.
     */
    public static function configFor(array $baseConfig, array $device): array
    {
        $cfg = $baseConfig;
        $cfg['source'] = $device['source_type'];

        if ($device['source_type'] === 'biotime') {
            $host = rtrim((string) $device['host'], '/');
            if (!preg_match('#^https?://#i', $host)) {
                $host = 'http://' . $host;
            }
            $port = (int) ($device['port'] ?? 80);
            $hasPort = parse_url($host, PHP_URL_PORT) !== null;
            $baseUrl = ($hasPort || $port === 80 || $port === 443 || $port <= 0)
                ? $host
                : $host . ':' . $port;

            $cfg['biotime'] = [
                'base_url' => $baseUrl,
                'username' => (string) ($device['username'] ?? ''),
                'password' => (string) ($device['password'] ?? ''),
                'timeout'  => max(5, (int) ($device['timeout'] ?? 30)),
            ];
        } else {
            $host = (string) $device['host'];
            $host = preg_replace('#^https?://#i', '', $host);
            $host = explode(':', $host)[0];
            $cfg['device'] = [
                'ip'      => $host,
                'port'    => (int) ($device['port'] ?? 4370),
                'timeout' => max(5, min(60, (int) ($device['timeout'] ?? 30))),
            ];
        }

        return $cfg;
    }

    /**
     * Fast reachability test for a device row (TCP probe for ZKTeco,
     * login test for BioTime).
     */
    public static function testConnection(array $baseConfig, array $device): array
    {
        $start = microtime(true);
        $cfg = self::configFor($baseConfig, $device);

        if ($device['source_type'] === 'biotime') {
            $client = new BioTimeClient($cfg['biotime']);
            $client->login();
            $ms = (int) round((microtime(true) - $start) * 1000);
            return [
                'reachable'  => true,
                'source'     => 'biotime',
                'target'     => $cfg['biotime']['base_url'],
                'latency_ms' => $ms,
                'message'    => 'Authenticated with BioTime server.',
            ];
        }

        $ip   = $cfg['device']['ip'];
        $port = $cfg['device']['port'];
        $fp = @fsockopen($ip, $port, $errno, $errstr, 5);
        $ms = (int) round((microtime(true) - $start) * 1000);
        if (!$fp) {
            return [
                'reachable'  => false,
                'source'     => 'device',
                'target'     => "$ip:$port",
                'latency_ms' => $ms,
                'message'    => $errstr ?: "Cannot reach $ip:$port (error $errno)",
            ];
        }
        fclose($fp);
        return [
            'reachable'  => true,
            'source'     => 'device',
            'target'     => "$ip:$port",
            'latency_ms' => $ms,
            'message'    => "TCP port $port is open at $ip.",
        ];
    }

    public static function markSynced(PDO $db, int $id): void
    {
        $db->prepare('UPDATE devices SET last_synced_at = NOW() WHERE id = :id')
           ->execute(['id' => $id]);
    }
}
