<?php
/**
 * Connection settings for the ZKTeco device and your MySQL database.
 * Keep this file out of version control if you commit real credentials
 * (add it to .gitignore and use config.example.php as a template instead).
 */

return [
    'device' => [
        'ip'   => '192.168.1.201', // <-- change to your iFace990 Plus's LAN IP
        'port' => 4370,            // default ZKTeco port, do not change
        'timeout' => 30,           // seconds
    ],

    'database' => [
        'host'     => '127.0.0.1',
        'port'     => 3306,
        'name'     => 'attendance_db',
        'user'     => 'attendance_user',
        'password' => 'change_me',
        'charset'  => 'utf8mb4',
    ],

    'payroll' => [
        'overtime_multiplier'   => 1.5,
        'monthly_standard_hours' => 173.33, // ~40h/week over 4.333 weeks
    ],

    'attendance' => [
        'default_shift_id' => 1,
    ],

    // ---- BioTime 8.5 server (optional, alternative source to 'device') ----
    // Only used by sync_biotime.php / the 'biotime' source. Leaving this here
    // changes nothing on its own -- the device path is untouched.
    'biotime' => [
        'base_url' => 'http://192.168.0.16:81',
        'username' => 'admin',
        'password' => 'SunAdmin123',
        'timeout'  => 30,
    ],

    // Which source /api/device/sync uses: 'device' (direct terminal, current
    // behaviour) or 'biotime'. The CLIs are separate scripts either way, so
    // rolling back is just setting this to 'device' again.
    'source' => 'biotime',
];
