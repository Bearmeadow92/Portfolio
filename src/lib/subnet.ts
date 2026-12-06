/**
 * @file IPv4 subnet math with 32-bit unsigned integers.
 * Every operation is O(1). `>>> 0` forces JavaScript numbers back to unsigned 32-bit.
 *
 * The key idea: an IPv4 address is just a 32-bit number written as four bytes. Once it
 * is a number, subnetting is pure bitwise logic.
 *   - The mask has `cidr` one bits followed by zeros: /24 is 255.255.255.0.
 *   - network   = ip AND mask      (keep the network bits, zero the host bits)
 *   - broadcast = network OR ~mask (set every host bit to one)
 *   - addresses = 2 ^ (32 - cidr)
 *
 * Why `>>> 0` everywhere: JavaScript's bitwise operators work on SIGNED 32-bit integers,
 * so 255.255.255.0 would come out negative. An unsigned right shift by zero reinterprets
 * the same bits as an unsigned number, which is what an IP address is.
 */

// Everything the Subnet Calculator shows, already formatted as display strings and numbers.
export interface SubnetInfo {
  ip: string;
  cidr: number;
  mask: string;
  wildcard: string;
  network: string;
  broadcast: string;
  firstHost: string;
  lastHost: string;
  totalAddresses: number;
  usableHosts: number;
  ipClass: string;
  scope: string;
  binaryIp: string;
  binaryMask: string;
}

/**
 * Parses dotted decimal ("10.0.0.1") into an unsigned 32-bit integer, or null if invalid.
 *
 * Pseudocode:
 *   split on "." -> must be exactly 4 parts
 *   value = 0
 *   for each part:
 *     must be 1 to 3 digits with no leading zero, and at most 255
 *     value = (value shifted left 8 bits) OR part     (append one byte on the right)
 *   return value as unsigned
 */
export function parseIp(ip: string): number | null {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    // Reject empty parts, signs, and leading zeros like "01" (ambiguous octal notation).
    if (!/^\d{1,3}$/.test(part) || (part.length > 1 && part.startsWith("0"))) return null;
    const n = Number(part);
    if (n > 255) return null;
    // Shift what we have so far left one byte and drop the new octet into the low byte.
    // For "10.0.0.1": 10, then 10<<8 = 2560, then 655360, then 167772160 | 1.
    value = (value << 8) | n;
  }
  return value >>> 0;
}

/** Formats an unsigned 32-bit integer as dotted decimal. */
export function toIp(n: number): string {
  // The reverse of parseIp: shift each byte down to the bottom and mask off the rest.
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
}

/** Formats a 32-bit value as four dot separated binary octets. */
export function toBinary(n: number): string {
  // Base 2 string, padded to all 32 bits, then a dot inserted after every 8 digits
  // except the last group (the (?!$) lookahead).
  return (n >>> 0).toString(2).padStart(32, "0").replace(/(.{8})(?!$)/g, "$1.");
}

/**
 * Converts a prefix length to a subnet mask.
 * /0 is special cased because JavaScript shifts are modulo 32, so `x << 32` equals `x << 0`.
 */
export function cidrToMask(cidr: number): number {
  // Start with 32 one bits and shift left by the number of HOST bits, which pushes zeros
  // in from the right. /24: shift by 8 gives 11111111.11111111.11111111.00000000.
  return cidr === 0 ? 0 : (0xffffffff << (32 - cidr)) >>> 0;
}

/**
 * Legacy address class plus the special-purpose range (private, loopback, and so on).
 *
 * Pseudocode:
 *   class = decided by the first octet (A under 128, B under 192, C under 224, ...)
 *   scope = check the reserved blocks in order (private, loopback, link-local, CGNAT,
 *           multicast); the first block that contains the address wins; else "Public"
 */
function classify(ip: number): { ipClass: string; scope: string } {
  const first = ip >>> 24;
  const ipClass = first < 128 ? "A" : first < 192 ? "B" : first < 224 ? "C" : first < 240 ? "D (multicast)" : "E (reserved)";
  // An address is inside a block when masking it with the block's prefix gives the
  // block's base address. Same trick as computing the network address.
  const inRange = (base: string, bits: number) => ((ip & cidrToMask(bits)) >>> 0) === parseIp(base);
  let scope = "Public";
  if (inRange("10.0.0.0", 8) || inRange("172.16.0.0", 12) || inRange("192.168.0.0", 16)) scope = "Private (RFC 1918)";
  else if (inRange("127.0.0.0", 8)) scope = "Loopback";
  else if (inRange("169.254.0.0", 16)) scope = "Link-local (APIPA)";
  else if (inRange("100.64.0.0", 10)) scope = "Carrier-grade NAT";
  else if (first >= 224) scope = "Multicast / reserved";
  return { ipClass, scope };
}

/**
 * Accepts "10.0.0.5/24" or an IP plus a separate CIDR. Returns null on invalid input.
 *
 * Pseudocode, with 192.168.1.77/26 as the example:
 *   ip        = parse the address                  192.168.1.77
 *   mask      = 26 one bits then 6 zero bits         255.255.255.192
 *   network   = ip AND mask                          192.168.1.64
 *   broadcast = network OR (NOT mask)                192.168.1.127
 *   total     = 2^(32 - 26)                          64 addresses
 *   usable    = total - 2 (network and broadcast)    62 hosts
 *   first / last host = network + 1 / broadcast - 1  .65 to .126
 *   except /31 and /32, where every address is usable (see below)
 */
export function calculateSubnet(input: string, cidrOverride?: number): SubnetInfo | null {
  // Split "ip/cidr". With no slash, cidrPart is undefined and the prefix defaults to /24.
  const [ipPart, cidrPart] = input.split("/");
  const ip = parseIp(ipPart ?? "");
  const cidr = cidrOverride ?? (cidrPart === undefined ? 24 : Number(cidrPart));
  if (ip === null || !Number.isInteger(cidr) || cidr < 0 || cidr > 32) return null;

  const mask = cidrToMask(cidr);
  const network = (ip & mask) >>> 0;
  // ~mask flips the mask, giving ones in exactly the host bit positions (the wildcard).
  const broadcast = (network | ~mask) >>> 0;
  // ** (exponent) instead of 1 << n, because 1 << 32 overflows in 32-bit math, while
  // /0 really does hold 4,294,967,296 addresses.
  const total = 2 ** (32 - cidr);

  // /31 is point-to-point (RFC 3021) and /32 is a single host: both have no network/broadcast waste.
  // Normal subnets reserve two addresses: the network address and the broadcast address.
  const usable = cidr >= 31 ? total : total - 2;
  const first = cidr >= 31 ? network : network + 1;
  const last = cidr >= 31 ? broadcast : broadcast - 1;

  return {
    ip: toIp(ip),
    cidr,
    mask: toIp(mask),
    wildcard: toIp(~mask >>> 0),
    network: toIp(network),
    broadcast: toIp(broadcast),
    firstHost: toIp(first),
    lastHost: toIp(last),
    totalAddresses: total,
    usableHosts: usable,
    ...classify(ip),
    binaryIp: toBinary(ip),
    binaryMask: toBinary(mask),
  };
}
