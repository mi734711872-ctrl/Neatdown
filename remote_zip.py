import requests
import struct
import re
import socket

from urllib.parse import urlparse
from ipaddress import ip_address

TIMEOUT = (12, 30)
MAX_DIRECTORY = 16 * 1024 * 1024
TAIL_SIZE = 65557


def validate_url(url):
    p = urlparse(url)

    if p.scheme not in ("http", "https") or not p.hostname:
        raise ValueError("Invalid HTTP or HTTPS URL")

    if p.username or p.password:
        raise ValueError("URLs with embedded credentials are not allowed")

    host = p.hostname.lower()

    if host == "localhost" or host.endswith(".localhost"):
        raise ValueError("Local hosts are not allowed")

    port = p.port or (443 if p.scheme == "https" else 80)

    try:
        addresses = [ip_address(host)]
    except ValueError:
        try:
            addresses = [
                ip_address(x[4][0])
                for x in socket.getaddrinfo(host, port)
            ]
        except Exception:
            raise ValueError("Cannot resolve remote host")

    for address in addresses:
        if not address.is_global:
            raise ValueError("Private or local network hosts are blocked")

    return url


def get_range(url, start, end):
    if start < 0 or end < start:
        raise ValueError("Invalid byte range")

    r = requests.get(
        url,
        headers={
            "Range": f"bytes={start}-{end}",
            "Accept-Encoding": "identity"
        },
        stream=True,
        timeout=TIMEOUT,
        allow_redirects=True
    )

    if r.status_code != 206:
        status = r.status_code
        r.close()
        raise ValueError(
            f"Server did not return 206 Partial Content "
            f"(received {status}). Range may be unsupported."
        )

    data = r.raw.read(end - start + 1)
    headers = dict(r.headers)
    r.close()

    if len(data) != end - start + 1:
        raise ValueError("Incomplete HTTP Range response")

    return data, headers


def read_zip64_directory(url, size, eocd_pos, tail):
    locator_pos = eocd_pos - 20

    if locator_pos < 0:
        raise ValueError("ZIP64 locator not found")

    locator = tail[locator_pos:locator_pos + 20]

    if len(locator) != 20:
        raise ValueError("Incomplete ZIP64 locator")

    fields = struct.unpack("<4sIQI", locator)

    if fields[0] != b"PK\x06\x07":
        raise ValueError("ZIP64 locator signature not found")

    locator_disk = fields[1]
    zip64_eocd_offset = fields[2]
    total_disks = fields[3]

    if locator_disk != 0 or total_disks != 1:
        raise ValueError("Multi-disk ZIP64 archives are unsupported")

    record, headers = get_range(
        url, zip64_eocd_offset, zip64_eocd_offset + 55
    )

    fields = struct.unpack("<4sQ2H2I4Q", record)

    if fields[0] != b"PK\x06\x06":
        raise ValueError("Invalid ZIP64 End of Central Directory")

    record_size = fields[1]

    if record_size < 44:
        raise ValueError("Invalid ZIP64 directory record size")

    disk = fields[4]
    cd_disk = fields[5]
    disk_entries = fields[6]
    total_entries = fields[7]
    cd_size = fields[8]
    cd_offset = fields[9]

    if disk != 0 or cd_disk != 0 or disk_entries != total_entries:
        raise ValueError("Multi-disk ZIP64 archives are unsupported")

    if cd_size > MAX_DIRECTORY:
        raise ValueError("ZIP directory exceeds 16 MB safety limit")

    if cd_offset + cd_size > size:
        raise ValueError("ZIP64 directory points outside the archive")

    return total_entries, cd_size, cd_offset


def parse_zip64_extra(extra, compressed, uncompressed, local_offset, disk):
    pos = 0

    while pos + 4 <= len(extra):
        header_id, data_size = struct.unpack_from("<HH", extra, pos)
        pos += 4

        if pos + data_size > len(extra):
            raise ValueError("Invalid ZIP extra field")

        data = extra[pos:pos + data_size]
        pos += data_size

        if header_id != 0x0001:
            continue

        cursor = 0

        if uncompressed == 0xFFFFFFFF:
            if cursor + 8 > len(data):
                raise ValueError("Missing ZIP64 uncompressed size")
            uncompressed = struct.unpack_from("<Q", data, cursor)[0]
            cursor += 8

        if compressed == 0xFFFFFFFF:
            if cursor + 8 > len(data):
                raise ValueError("Missing ZIP64 compressed size")
            compressed = struct.unpack_from("<Q", data, cursor)[0]
            cursor += 8

        if local_offset == 0xFFFFFFFF:
            if cursor + 8 > len(data):
                raise ValueError("Missing ZIP64 local header offset")
            local_offset = struct.unpack_from("<Q", data, cursor)[0]
            cursor += 8

        if disk == 0xFFFF:
            if cursor + 4 > len(data):
                raise ValueError("Missing ZIP64 disk number")
            disk = struct.unpack_from("<I", data, cursor)[0]

        return compressed, uncompressed, local_offset, disk

    if (
        compressed == 0xFFFFFFFF
        or uncompressed == 0xFFFFFFFF
        or local_offset == 0xFFFFFFFF
        or disk == 0xFFFF
    ):
        raise ValueError("ZIP64 extra field is missing")

    return compressed, uncompressed, local_offset, disk


def inspect_archive(url):
    url = validate_url(url)

    # Probe archive size using HTTP Range
    data, headers = get_range(url, 0, 0)

    content_range = headers.get("Content-Range", "")
    match = re.fullmatch(r"bytes\s+0-0/(\d+)", content_range)

    if not match or len(data) != 1:
        raise ValueError("Invalid Content-Range response")

    size = int(match.group(1))

    if size < 22:
        raise ValueError("File is too small to be a ZIP archive")

    # Read tail for EOCD
    start = max(0, size - TAIL_SIZE)
    tail, headers = get_range(url, start, size - 1)

    if len(tail) != size - start:
        raise ValueError("Incomplete ZIP tail response")

    signature = b"PK\x05\x06"
    pos = tail.rfind(signature)

    if pos < 0 or pos + 22 > len(tail):
        raise ValueError("ZIP End of Central Directory not found")

    fields = struct.unpack_from("<4s4H2IH", tail, pos)

    disk = fields[1]
    cd_disk = fields[2]
    disk_entries = fields[3]
    total_entries = fields[4]
    cd_size = fields[5]
    cd_offset = fields[6]
    comment_length = fields[7]

    if pos + 22 + comment_length > len(tail):
        raise ValueError("Invalid ZIP comment length")

    if disk != 0 or cd_disk != 0 or disk_entries != total_entries:
        raise ValueError("Multi-disk ZIP archives are unsupported")

    zip64 = (
        total_entries == 0xFFFF
        or cd_size == 0xFFFFFFFF
        or cd_offset == 0xFFFFFFFF
    )

    if zip64:
        total_entries, cd_size, cd_offset = read_zip64_directory(
            url, size, pos, tail
        )

    if cd_size > MAX_DIRECTORY:
        raise ValueError("ZIP directory exceeds 16 MB safety limit")

    if cd_offset + cd_size > size:
        raise ValueError("ZIP directory points outside the archive")

    entries = []

    if cd_size:
        directory, headers = get_range(
            url, cd_offset, cd_offset + cd_size - 1
        )
    else:
        directory = b""

    if len(directory) != cd_size:
        raise ValueError("Incomplete ZIP central directory")

    offset = 0

    for _ in range(total_entries):
        if offset + 46 > len(directory):
            raise ValueError("Truncated ZIP central directory")

        if directory[offset:offset + 4] != b"PK\x01\x02":
            raise ValueError("Invalid ZIP central directory entry")

        fields = struct.unpack_from("<4s6H3I5H2I", directory, offset)

        flags = fields[3]
        method = fields[4]
        crc = fields[7]
        compressed = fields[8]
        uncompressed = fields[9]
        name_len = fields[10]
        extra_len = fields[11]
        comment_len = fields[12]
        disk_start = fields[13]
        local_offset = fields[16]

        end = offset + 46 + name_len + extra_len + comment_len

        if end > len(directory):
            raise ValueError("ZIP entry extends beyond directory")

        raw_name = directory[offset + 46:offset + 46 + name_len]

        extra_start = offset + 46 + name_len
        extra = directory[extra_start:extra_start + extra_len]

        compressed, uncompressed, local_offset, disk_start = (
            parse_zip64_extra(
                extra,
                compressed,
                uncompressed,
                local_offset,
                disk_start
            )
        )

        if disk_start != 0:
            raise ValueError("Multi-disk ZIP entries are unsupported")

        if flags & 0x800:
            name = raw_name.decode("utf-8", errors="replace")
        else:
            name = raw_name.decode("cp437", errors="replace")

        entries.append({
            "name": name,
            "compressed": compressed,
            "size": uncompressed,
            "method": method,
            "flags": flags,
            "crc": f"{crc:08x}",
            "offset": local_offset,
            "directory": name.endswith("/")
        })

        offset = end

    return {
        "url": url,
        "size": size,
        "range": True,
        "zip64": zip64,
        "count": len(entries),
        "entries": entries
    }


def format_size(size):
    units = ["B", "KB", "MB", "GB", "TB"]
    value = float(size)

    for unit in units:
        if value < 1024 or unit == "TB":
            return f"{value:.2f} {unit}"
        value /= 1024

    return str(size)


def stream_entry(url, entry):
    import zlib

    url = validate_url(url)

    if entry.get("directory"):
        raise ValueError("Cannot download a directory entry")

    method = entry["method"]
    flags = entry.get("flags", 0)

    if flags & 1:
        raise ValueError("Encrypted ZIP entries are not supported")

    if method not in (0, 8):
        raise ValueError(f"Unsupported ZIP compression method: {method}")

    offset = entry["offset"]

    # Read local file header
    header, headers = get_range(url, offset, offset + 29)

    if header[:4] != b"PK\x03\x04":
        raise ValueError("Invalid ZIP local file header")

    fields = struct.unpack("<4s5H3I2H", header)

    local_method = fields[3]
    name_len = fields[9]
    extra_len = fields[10]

    if local_method != method:
        raise ValueError("ZIP compression method mismatch")

    data_start = offset + 30 + name_len + extra_len
    compressed_size = entry["compressed"]

    if compressed_size == 0:
        return

    response = requests.get(
        url,
        headers={
            "Range": f"bytes={data_start}-{data_start + compressed_size - 1}",
            "Accept-Encoding": "identity"
        },
        stream=True,
        timeout=TIMEOUT,
        allow_redirects=True
    )

    if response.status_code != 206:
        response.close()
        raise ValueError(
            f"Server did not return 206 for file data "
            f"(received {response.status_code})"
        )

    decompressor = zlib.decompressobj(-15) if method == 8 else None

    try:
        for chunk in response.iter_content(chunk_size=256 * 1024):
            if not chunk:
                continue

            if decompressor:
                output = decompressor.decompress(chunk)
                if output:
                    yield output
            else:
                yield chunk

        if decompressor:
            output = decompressor.flush()
            if output:
                yield output

    finally:
        response.close()
