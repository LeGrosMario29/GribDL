import axios from 'axios';
import fs from 'fs';
import path from 'path';

async function testBbox(label: string, bbox: any) {
  try {
    console.log(`\n--- TESTING BBOX: ${label} ---`);
    const response = await axios.post('http://localhost:3000/api/fetch-grib', {
      modelId: 'gfs',
      bbox,
      timeFrameDays: 1,
      timeStepHours: 3,
      variables: ['wind']
    });

    const { filename } = response.data;
    console.log(`API Success: ${filename}`);

    const filePath = path.join(process.cwd(), 'downloads', filename);
    const buf = fs.readFileSync(filePath);
    
    // GDS starts at offset 8 (Sec0) + 28 (PDS) = 36
    const ni = buf.readUInt16BE(36 + 6);
    const nj = buf.readUInt16BE(36 + 8);
    const dx = buf.readUInt16BE(36 + 23);
    const dy = buf.readUInt16BE(36 + 25);
    
    console.log(`Grid: ${ni}x${nj}, Resolution: ${dx/1000}x${dy/1000}`);
    
    // Check if total length in Sec0 matches physical size roughly
    const totalLen = (buf.readUInt8(4) << 16) | (buf.readUInt8(5) << 8) | buf.readUInt8(6);
    console.log(`Total Length encoded: ${totalLen}, Actual buffer size: ${buf.length}`);

    if (totalLen > buf.length) throw new Error("CRITICAL: Encoded length > actual buffer size");
    
    console.log('--- TEST PASSED ---');
  } catch (err: any) {
    console.error(`Test FAILED for ${label}:`, err.response?.data?.error || err.message);
  }
}

async function runTests() {
  await testBbox('Small Bretagne', { latMin: 47.0, latMax: 48.0, lonMin: -5.0, lonMax: -4.0 });
  await testBbox('Large Gascogne', { latMin: 43.0, latMax: 48.0, lonMin: -8.0, lonMax: -1.0 });
}

runTests();
