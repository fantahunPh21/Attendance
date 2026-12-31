<?php

declare(strict_types=1);

/**
 * CLI helper to seed/update an app user (admin_users) for the web frontend.
 *
 * Usage:
 *   php create_admin.php <username> <password> [role] [name]
 *
 *   role (default: admin): admin | hr | user
 *
 * Example:
 *   php create_admin.php admin secret123 admin "System Admin"
 */

require __DIR__ . '/vendor/autoload.php';
require __DIR__ . '/Database.php';

if ($argc < 3) {
    fwrite(STDERR, "Usage: php create_admin.php <username> <password> [role] [name]\n");
    exit(1);
}

[$script, $username, $password] = $argv;
$role = $argv[3] ?? 'admin';
$name = $argv[4] ?? null;

if ($argc >= 4 && !in_array($role, ['admin', 'hr', 'user'], true)) {
    fwrite(STDERR, "role must be one of: admin, hr, user\n");
    exit(1);
}
if (strlen($password) < 8) {
    fwrite(STDERR, "password must be at least 8 characters\n");
    exit(1);
}

$config = require __DIR__ . '/config.php';
$db     = Database::connect($config['database']);

$existing = $db->prepare('SELECT id FROM admin_users WHERE username = :u');
$existing->execute(['u' => $username]);
$hash = password_hash($password, PASSWORD_DEFAULT);

if ($existing->fetchColumn()) {
    $db->prepare('UPDATE admin_users SET password_hash = :h, role = :r, name = :n WHERE username = :u')
       ->execute(['h' => $hash, 'r' => $role, 'n' => $name, 'u' => $username]);
    echo "Updated user '$username' (role: $role).\n";
} else {
    $db->prepare('INSERT INTO admin_users (username, password_hash, name, role) VALUES (:u, :h, :n, :r)')
       ->execute(['u' => $username, 'h' => $hash, 'n' => $name, 'r' => $role]);
    echo "Created user '$username' (role: $role).\n";
}