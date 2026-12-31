<?php

declare(strict_types=1);

namespace App;

use PDO;

final class Auth
{
    private const TOKEN_TTL_SECONDS = 86400; // 24h

    /**
     * Verify username/password and check account gate status.
     *
     * Returns ['user' => array] on success, or ['error' => string, 'status' => int]
     * on failure so the API can tell pending/disabled accounts apart from bad passwords.
     */
    public static function attemptLogin(PDO $db, string $username, string $password): array
    {
        $stmt = $db->prepare('SELECT * FROM admin_users WHERE username = :u LIMIT 1');
        $stmt->execute(['u' => $username]);
        $user = $stmt->fetch();

        if (!$user || !password_verify($password, $user['password_hash'])) {
            return ['error' => 'invalid_credentials', 'status' => 401];
        }

        $accountStatus = (string) ($user['status'] ?? 'active');
        if ($accountStatus === 'pending') {
            return [
                'error'   => 'account_pending_approval',
                'message' => 'Your account is waiting for administrator approval.',
                'status'  => 403,
            ];
        }
        if ($accountStatus === 'disabled') {
            return [
                'error'   => 'account_disabled',
                'message' => 'This account has been disabled by an administrator.',
                'status'  => 403,
            ];
        }

        $token   = bin2hex(random_bytes(32));
        $expires = date('Y-m-d H:i:s', time() + self::TOKEN_TTL_SECONDS);

        $db->prepare(
            'UPDATE admin_users
             SET token = :t, token_expires_at = :e, last_login_at = NOW()
             WHERE id = :id'
        )->execute(['t' => $token, 'e' => $expires, 'id' => $user['id']]);

        return ['user' => self::payload($user, $token)];
    }

    /** Backwards-compatible helper returning user payload or null. */
    public static function login(PDO $db, string $username, string $password): ?array
    {
        $res = self::attemptLogin($db, $username, $password);
        return $res['user'] ?? null;
    }

    public static function logout(PDO $db, string $token): void
    {
        $db->prepare('UPDATE admin_users SET token = NULL, token_expires_at = NULL WHERE token = :t')
           ->execute(['t' => $token]);
    }

    /**
     * Resolve the current user from the Authorization: Bearer header.
     * Enforces status = 'active' so revoking/disabling takes effect immediately.
     */
    public static function authenticate(PDO $db): ?array
    {
        $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        if (!preg_match('/^Bearer\s+([A-Fa-f0-9]{64})$/i', $header, $m)) {
            return null;
        }

        $stmt = $db->prepare(
            "SELECT * FROM admin_users
             WHERE token = :t AND token_expires_at > NOW() AND status = 'active'
             LIMIT 1"
        );
        $stmt->execute(['t' => $m[1]]);
        $user = $stmt->fetch();

        return $user ? self::payload($user) : null;
    }

    public static function presentAdmin(array $user): array
    {
        return [
            'id'            => (int) $user['id'],
            'username'      => $user['username'],
            'name'          => $user['name'],
            'role'          => $user['role'],
            'status'        => $user['status'] ?? 'active',
            'employee_id'   => isset($user['employee_id']) && $user['employee_id'] !== null ? (int) $user['employee_id'] : null,
            'employee_name' => $user['employee_name'] ?? null,
            'last_login_at' => $user['last_login_at'] ?? null,
            'created_at'    => $user['created_at'] ?? null,
        ];
    }

    private static function payload(array $user, ?string $token = null): array
    {
        $out = [
            'id'          => (int) $user['id'],
            'username'    => $user['username'],
            'name'        => $user['name'],
            'role'        => $user['role'],
            'status'      => $user['status'] ?? 'active',
            'employee_id' => isset($user['employee_id']) && $user['employee_id'] !== null ? (int) $user['employee_id'] : null,
        ];
        if ($token !== null) {
            $out['token'] = $token;
        }
        return $out;
    }
}
