<?php

declare(strict_types=1);

namespace App;

use Jmrashed\Zkteco\Lib\ZKTeco;

/**
 * Device connection helper. Constructs a ZKTeco client and overrides the
 * library's hardcoded 60s socket timeout with the value from config
 * (config['device']['timeout'], default 30s) so unreachable-device calls
 * fail fast instead of hanging the API/CLI.
 */
final class Device
{
    public static function connect(array $config): ZKTeco
    {
        $ip   = $config['device']['ip'];
        $port = (int) ($config['device']['port'] ?? 4370);
        $timeout = max(5, min(60, (int) ($config['device']['timeout'] ?? 30)));

        $zk = new ZKTeco($ip, $port);

        $t = ['sec' => $timeout, 'usec' => 0];
        socket_set_option($zk->_zkclient, SOL_SOCKET, SO_RCVTIMEO, $t);
        socket_set_option($zk->_zkclient, SOL_SOCKET, SO_SNDTIMEO, $t);

        if (!$zk->connect()) {
            throw new \RuntimeException("Device unreachable at $ip");
        }
        return $zk;
    }
}