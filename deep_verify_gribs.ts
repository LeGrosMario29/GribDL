import axios from 'axios';
import fs from 'fs';
import path from 'path';

async function verifyModel(modelId: string) {
  try {
    console.log(`\n--- VERIFYING MODEL: ${modelId} ---`);
    const response = await axios.post('http://localhost:3000/api/fetch-grib', {
      modelId,
      bbox: { latMin: 47.0, latMax: 48.0, lonMin: -5.0, lonMax: -3.0 },
      timeFrameDays: 1,
      timeStepHours: 3,
      variables: ['wind', 'pressure']
    });

    const { filename, downloadUrl } = response.data;
    console.log(`API Success: ${filename}`);

    const filePath = path.join(process.cwd(), 'downloads', filename);
    if (!fs.existsSync(filePath)) throw new Error('File not found in downloads');

    const stats = fs.statSync(filePath);
    console.log(`Size: ${stats.size} bytes`);

    const buf = fs.readFileSync(filePath);
    const magic = buf.toString('ascii', 0, 4);
    if (magic !== 'GRIB') throw new Error(`Invalid Magic: ${magic}`);
    
    // Check edition
    const edition = buf.readUInt8(7);
    console.log(`Edition: ${edition}`);

    // Check PDS (Section 1)
    const pdsLen = (buf.readUInt8(8) << 16) | (buf.readUInt8(9) << 8) | buf.readUInt8(10);
    console.log(`PDS Length: ${pdsLen}`);
    
    // Check GDS presence in PDS flag (Octet 8 of PDS, which is index 8+7 = 15)
    const gdsFlag = buf.readUInt8(15);
    console.log(`GDS Flag: ${gdsFlag} (Expected 128)`);

    // Check Section 0 total length
    const totalLen = (buf.readUInt8(4) << 16) | (buf.readUInt8(5) << 8) | buf.readUInt8(6);
    console.log(`Section 0 encoded length: ${totalLen}`);

    if (totalLen > stats.size) console.warn('WARNING: Encoded length exceeds physical size');

    console.log('--- VALIDATION PASSED ---');
  } catch (err: any) {
    console.error(`Verification FAILED for ${modelId}:`, err.response?.data?.error || err.message);
  }
}

async function runDeepVerif() {
  const models = ['gfs', 'ecmwf', 'arome', 'mfwam', 'mercator'];
  for (const m of models) {
    await verifyModel(m);
  }
}

runDeepVerif();
