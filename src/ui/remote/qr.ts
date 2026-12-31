// Minimal QR encoder for the phone-remote pairing link.
//
// Byte mode only, versions 1 to 4, error levels M and L, and only the
// single-RS-block combinations: the pairing URL is short (about 45 chars),
// so anything bigger is dead weight. Pure TypeScript, no dependencies: the
// matrix comes back as booleans and renders as SVG in the settings panel.

/** Galois-field multiply (GF(2^8), modulus 0x11d). */
function gfMultiply(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i -= 1) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

/**
 * RS generator-polynomial coefficients, highest power first: result[j] holds
 * the coefficient of x^(length-j). Built as the product (x + 2^0)(x + 2^1)...
 */
function rsDivisor(length: number): number[] {
  const result = new Array<number>(length).fill(0);
  result[length - 1] = 1;
  let root = 1;
  for (let i = 0; i < length; i += 1) {
    for (let j = 0; j < length; j += 1) {
      result[j] = gfMultiply(result[j] as number, root);
      if (j + 1 < length) result[j] = (result[j] as number) ^ (result[j + 1] as number);
    }
    root = gfMultiply(root, 2);
  }
  return result;
}

/** Error-correction codewords for a message (data codewords, highest first). */
function rsRemainder(data: number[], divisor: number[]): number[] {
  const result = divisor.map(() => 0);
  for (const byte of data) {
    const factor = (byte ^ (result.shift() as number)) & 0xff;
    result.push(0);
    for (let j = 0; j < divisor.length; j += 1) {
      result[j] = (result[j] as number) ^ gfMultiply(divisor[j] as number, factor);
    }
  }
  return result;
}

interface Block {
  version: number;
  level: "M" | "L";
  data: number;
  ec: number;
}

/** Version table (single RS block only): data codewords, then EC codewords. */
const BLOCKS: Block[] = [
  { version: 1, level: "M", data: 16, ec: 10 },
  { version: 1, level: "L", data: 19, ec: 7 },
  { version: 2, level: "M", data: 28, ec: 16 },
  { version: 2, level: "L", data: 34, ec: 10 },
  { version: 3, level: "M", data: 44, ec: 26 },
  { version: 3, level: "L", data: 55, ec: 15 },
  { version: 4, level: "L", data: 80, ec: 20 },
];

function chooseBlock(byteLength: number): Block {
  // Byte mode spends 4 mode bits + 8 length bits, so capacity is data - 2.
  const block = BLOCKS.find((candidate) => candidate.data - 2 >= byteLength);
  if (!block) throw new Error(`QR payload too long: ${byteLength} bytes`);
  return block;
}

function buildCodewords(payload: Uint8Array, block: Block): number[] {
  const bits: boolean[] = [];
  const push = (value: number, count: number): void => {
    for (let i = count - 1; i >= 0; i -= 1) bits.push(((value >>> i) & 1) === 1);
  };
  push(0b0100, 4);
  push(payload.length, 8);
  for (const byte of payload) push(byte, 8);
  // Terminator: up to four zero bits, then pad to a byte boundary.
  const capacityBits = block.data * 8;
  push(0, Math.min(4, capacityBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(false);
  const dataCodewords: number[] = [];
  for (let i = 0; i < bits.length / 8; i += 1) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) {
      byte = (byte << 1) | (bits[i * 8 + j] ? 1 : 0);
    }
    dataCodewords.push(byte);
  }
  // Pad codewords alternate until the block is full.
  for (let i = dataCodewords.length; i < block.data; i += 1) {
    dataCodewords.push(i % 2 === 0 ? 0xec : 0x11);
  }
  const ecCodewords = rsRemainder(dataCodewords, rsDivisor(block.ec));
  return [...dataCodewords, ...ecCodewords];
}

// Format-info BCH(15,5): 2 level bits + 3 mask bits, generator 0x537, XOR 0x5412.
const FORMAT_MASK = 0b101010000010010;
const LEVEL_BITS: Record<Block["level"], number> = { M: 0b00, L: 0b01 };

function formatBits(level: Block["level"], mask: number): number {
  const data = (LEVEL_BITS[level] << 3) | mask;
  const bitLength = (value: number): number => {
    let length = 0;
    let rest = value;
    while (rest !== 0) {
      length += 1;
      rest >>>= 1;
    }
    return length;
  };
  let rem = data << 10;
  while (bitLength(rem) - 11 >= 0) rem ^= 0x537 << (bitLength(rem) - 11);
  return ((data << 10) | rem) ^ FORMAT_MASK;
}

const MASKS: Array<(x: number, y: number) => boolean> = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x, _y) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Penalty scores so an unlucky mask never ships (ISO 18004 section 8.8.2). */
function maskPenalty(matrix: boolean[][], size: number): number {
  let penalty = 0;
  // N1: runs of five or more same-colored modules, rows then columns.
  const scoreRun = (length: number): number => (length >= 5 ? 3 + (length - 5) : 0);
  for (let y = 0; y < size; y += 1) {
    let run = 1;
    for (let x = 1; x < size; x += 1) {
      if (matrix[y]![x] === matrix[y]![x - 1]) run += 1;
      else {
        penalty += scoreRun(run);
        run = 1;
      }
    }
    penalty += scoreRun(run);
  }
  for (let x = 0; x < size; x += 1) {
    let run = 1;
    for (let y = 1; y < size; y += 1) {
      if (matrix[y]![x] === matrix[y - 1]![x]) run += 1;
      else {
        penalty += scoreRun(run);
        run = 1;
      }
    }
    penalty += scoreRun(run);
  }
  // N2: 2x2 blocks of one color.
  for (let y = 0; y < size - 1; y += 1) {
    for (let x = 0; x < size - 1; x += 1) {
      const cell = matrix[y]![x] as boolean;
      if (cell === matrix[y]![x + 1] && cell === matrix[y + 1]![x] && cell === matrix[y + 1]![x + 1]) {
        penalty += 3;
      }
    }
  }
  // N3: finder-like run 1011101 with four light modules on either side.
  const pattern = [true, false, true, true, true, false, true];
  const scan = (get: (index: number) => boolean): number => {
    let hits = 0;
    for (let start = 0; start + 7 <= size; start += 1) {
      let matches = true;
      for (let offset = 0; offset < 7; offset += 1) {
        if (get(start + offset) !== pattern[offset]) matches = false;
      }
      if (!matches) continue;
      const before = start >= 4 && [1, 2, 3, 4].every((step) => !get(start - step));
      const after = start + 11 <= size && [7, 8, 9, 10].every((step) => !get(start + step));
      if (before || after) hits += 1;
    }
    return hits;
  };
  for (let y = 0; y < size; y += 1) penalty += 40 * scan((x) => matrix[y]![x] as boolean);
  for (let x = 0; x < size; x += 1) penalty += 40 * scan((y) => matrix[y]![x] as boolean);
  // N4: dark-module ratio drift from 50%.
  let dark = 0;
  for (const row of matrix) for (const cell of row) if (cell) dark += 1;
  const percent = (dark * 100) / (size * size);
  penalty += Math.ceil(Math.abs(percent - 50) / 5) * 10;
  return penalty;
}

function drawFunctionPatterns(size: number): { modules: boolean[][]; locked: boolean[][] } {
  const modules: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const locked: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean): void => {
    modules[y]![x] = dark;
    locked[y]![x] = true;
  };
  const ring = (cx: number, cy: number): void => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, dist !== 2 && dist !== 4);
      }
    }
  };
  ring(3, 3);
  ring(size - 4, 3);
  ring(3, size - 4);
  // Timing patterns.
  for (let i = 8; i < size - 8; i += 1) {
    const dark = i % 2 === 0;
    if (!locked[6]![i]) set(i, 6, dark);
    if (!locked[i]![6]) set(6, i, dark);
  }
  // Alignment patterns (versions 2+): every combo except the finder corners.
  const centers = size === 21 ? [] : [6, size - 7];
  for (const cy of centers) {
    for (const cx of centers) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) continue;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  // Reserve the format areas plus the dark module.
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      if (!locked[i]![8]) set(8, i, false);
      if (!locked[8]![i]) set(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i += 1) set(size - 1 - i, 8, false);
  for (let i = 0; i < 7; i += 1) set(8, size - 1 - i, false);
  set(8, size - 8, true); // the dark module
  return { modules, locked };
}

function placeData(modules: boolean[][], locked: boolean[][], size: number, codewords: number[]): void {
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (locked[y]![x]) continue;
        if (bitIndex < totalBits) {
          modules[y]![x] = (((codewords[bitIndex >>> 3] as number) >>> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex += 1;
        } else {
          modules[y]![x] = false; // remainder bits
        }
      }
    }
  }
}

function drawFormat(modules: boolean[][], size: number, level: Block["level"], mask: number): void {
  const bits = formatBits(level, mask);
  const bit = (index: number): boolean => ((bits >>> index) & 1) === 1;
  // First copy: down column 8 and across row 8, around the top-left finder.
  for (let i = 0; i <= 5; i += 1) modules[i]![8] = bit(i);
  modules[7]![8] = bit(6);
  modules[8]![8] = bit(7);
  modules[8]![7] = bit(8);
  for (let i = 9; i < 15; i += 1) modules[8]![14 - i] = bit(i);
  // Second copy: across row 8 by the top-right finder, down column 8 by the
  // bottom-left one.
  for (let i = 0; i < 8; i += 1) modules[8]![size - 1 - i] = bit(i);
  for (let i = 8; i < 15; i += 1) modules[size - 15 + i]![8] = bit(i);
}

/** Encodes text into a QR matrix. `modules[y][x]` is true for dark modules. */
export function qrMatrix(text: string): boolean[][] {
  const payload = new TextEncoder().encode(text);
  const block = chooseBlock(payload.length);
  const size = 21 + 4 * (block.version - 1);
  const codewords = buildCodewords(payload, block);
  const base = drawFunctionPatterns(size);
  placeData(base.modules, base.locked, size, codewords);

  let best: boolean[][] | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask += 1) {
    const trial: boolean[][] = base.modules.map((row) => row.slice());
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (!base.locked[y]![x] && MASKS[mask]!(x, y)) trial[y]![x] = !trial[y]![x];
      }
    }
    drawFormat(trial, size, block.level, mask);
    const score = maskPenalty(trial, size);
    if (score < bestScore) {
      bestScore = score;
      best = trial;
    }
  }
  if (!best) throw new Error("QR matrix failed to build");
  return best;
}
