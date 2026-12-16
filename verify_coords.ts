import fs from 'fs';
import path from 'path';

function readInt24(buf: Buffer, offset: number): number {
    let v = (buf.readUInt8(offset) << 16) | (buf.readUInt8(offset + 1) << 8) | buf.readUInt8(offset + 2);
    const sign = v & 0x800000;
    v &= 0x7FFFFF;
    return sign ? -v : v;
}

const filePath = path.join(process.cwd(), 'downloads', fs.readdirSync('downloads').filter(f => f.endsWith('.grb')).sort().pop()!);
console.log(`Verifying coordinates for: ${filePath}`);
const buf = fs.readFileSync(filePath);

// GDS starts at offset 8 (Sec0) + 28 (PDS) = 36
const la1 = readInt24(buf, 36 + 10);
const lo1 = readInt24(buf, 36 + 13);
const la2 = readInt24(buf, 36 + 17);
const lo2 = readInt24(buf, 36 + 20);

console.log(`La1: ${la1/1000}, Lo1: ${lo1/1000}`);
console.log(`La2: ${la2/1000}, Lo2: ${lo2/1000}`);

if (la1 > 0 && lo1 < 0) console.log("--- COORDINATES VALID (Signed Magnitude Correct) ---");
else console.warn("--- COORDINATES POTENTIALLY INVALID ---");
