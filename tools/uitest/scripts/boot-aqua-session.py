#!/usr/bin/python3
"""Cold-boot a headless concurrent macOS Aqua session via RFB 003.889 Type-30 DH.

Usage: boot-aqua-session.py <host> <port> <user>
Reads the user's login password from stdin (keeps credentials out of process args).
Requires macOS Screen Sharing enabled and DisableKerberos=true in
/Library/Preferences/com.apple.RemoteManagement.
"""
import ctypes
import hashlib
import os
import socket
import struct
import sys

_cc = ctypes.CDLL("/usr/lib/system/libcommonCrypto.dylib")
_cc.CCCrypt.argtypes = [
    ctypes.c_uint32, ctypes.c_uint32, ctypes.c_uint32,
    ctypes.c_void_p, ctypes.c_size_t, ctypes.c_void_p,
    ctypes.c_void_p, ctypes.c_size_t,
    ctypes.c_void_p, ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t),
]
_cc.CCCrypt.restype = ctypes.c_int32


def aes128_ecb_encrypt(key: bytes, data: bytes) -> bytes:
    out = ctypes.create_string_buffer(len(data))
    moved = ctypes.c_size_t(0)
    # kCCEncrypt=0, kCCAlgorithmAES=0, kCCOptionECBMode=2
    rc = _cc.CCCrypt(0, 0, 2, key, len(key), None, data, len(data), out, len(data), ctypes.byref(moved))
    if rc != 0:
        raise RuntimeError(f"CCCrypt failed: {rc}")
    return out.raw[: moved.value]


def recv_exact(sock: socket.socket, n: int) -> bytes:
    buf = bytearray()
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise EOFError(f"RFB EOF after {len(buf)}/{n} bytes")
        buf.extend(chunk)
    return bytes(buf)


def pad64(value: str) -> bytes:
    raw = value.encode("utf-8") + b"\x00"
    if len(raw) > 64:
        raise ValueError("credential exceeds 63 UTF-8 bytes")
    return raw + os.urandom(64 - len(raw))


def main() -> int:
    if len(sys.argv) != 4:
        sys.stderr.write("usage: boot-aqua-session.py <host> <port> <user>\n")
        return 2
    host, port_str, user = sys.argv[1], sys.argv[2], sys.argv[3]
    password = sys.stdin.read().rstrip("\r\n")
    if not password:
        sys.stderr.write("boot-aqua-session: empty password on stdin\n")
        return 2

    with socket.create_connection((host, int(port_str)), timeout=20) as sock:
        _banner = recv_exact(sock, 12)
        sock.sendall(b"RFB 003.889\n")

        count = recv_exact(sock, 1)[0]
        if count == 0:
            reason_len = struct.unpack(">I", recv_exact(sock, 4))[0]
            reason = recv_exact(sock, min(reason_len, 1024)).decode("utf-8", "replace")
            sys.stderr.write(f"boot-aqua-session: server rejected handshake: {reason}\n")
            return 1
        sec_types = list(recv_exact(sock, count))
        if 30 not in sec_types:
            sys.stderr.write(f"boot-aqua-session: RFB Type 30 unavailable (offered {sec_types}); check DisableKerberos\n")
            return 1
        sock.sendall(bytes([30]))

        gen, key_len = struct.unpack(">HH", recv_exact(sock, 4))
        prime = int.from_bytes(recv_exact(sock, key_len), "big")
        srv_pub = int.from_bytes(recv_exact(sock, key_len), "big")

        priv = int.from_bytes(os.urandom(key_len), "big") % (prime - 2) + 1
        cli_pub = pow(gen, priv, prime).to_bytes(key_len, "big")
        shared = pow(srv_pub, priv, prime).to_bytes(key_len, "big")
        aes_key = hashlib.md5(shared).digest()

        encrypted = aes128_ecb_encrypt(aes_key, pad64(user) + pad64(password))
        sock.sendall(encrypted + cli_pub)

        sec_result = struct.unpack(">I", recv_exact(sock, 4))[0]
        if sec_result != 0:
            sys.stderr.write(f"boot-aqua-session: RFB authentication failed (code {sec_result})\n")
            return 1

        # ClientInit (shared=1) starts the user's virtual Aqua session without disturbing the console.
        sock.sendall(b"\x01")
        sock.settimeout(10)
        try:
            _ = sock.recv(4096)
        except socket.timeout:
            pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
