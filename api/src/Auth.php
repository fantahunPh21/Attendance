<?php

declare(strict_types=1);

namespace App;

use PDO;

final class Auth
{
    private const TOKEN_TTL_SECONDS = 86400; // 24h

    /**
     * Verify username/password, issue a token, and return the user payload.
     */
    public static function login(PDO $db, string $username, string $password): ?array
    {
        $stmt = $db->prepare('SELECT * FROM admin_users WHERE username = :u LIMIT 1');
        $stmt->execute(['u' => $username]);
        $user = $stmt->fetch();

        if (!$user || !password_verify($password, $user['password_hash'])) {
            return null;
        }

        $token   = bin2hex(random_bytes(32));
        $expires = date('Y-m-d H:i:s', time() + self::TOKEN_TTL_SECONDS);

        $db->prepare('UPDATE admin_users SET token = :t, token_expires_at = :e WHERE id = :id')
           ->execute(['t' => $token, 'e' => $expires, 'id' => $user['id']]);

        return self::payload($user, $token);
    }

    public static function logout(PDO $db, string $token): void
    {
        $db->prepare('UPDATE admin_users SET token = NULL, token_expires_at = NULL WHERE token = :t')
           ->execute(['t' => $token]);
    }

    /**
     * Resolve the current user from the Authorization: Bearer header.
     */
    public static function authenticate(PDO $db): ?array
    {
        $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        if (!preg_match('/^Bearer\s+([A-Fa-f0-9]{64})$/i', $header, $m)) {
            return null;
        }

        $stmt = $db->prepare(
            'SELECT * FROM admin_users
             WHERE token = :t AND token_expires_at > NOW()
             LIMIT 1'
        );
        $stmt->execute(['t' => $m[1]]);
        $user = $stmt->fetch();

        return $user ? self::payload($user) : null;
    }

    private static function payload(array $user, ?string $token = null): array
    {
        return [
            'id'       => (int) $user['id'],
            'username' => $user['username'],
            'name'     => $user['name'],
            'role'     => $user['role'],
            'token'    => $token,
        ];
    }
}