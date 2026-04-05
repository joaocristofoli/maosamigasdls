const fs = require('fs');

// 1. patient-contact-utils.ts
try {
  let pcu = fs.readFileSync('src/lib/patient-contact-utils.ts', 'utf8');
  pcu = pcu.replace('export { resolvePatientContacts };', '');
  fs.writeFileSync('src/lib/patient-contact-utils.ts', pcu);
} catch (e) {}

// 2. patients/[id]/profile/route.ts
try {
  let ppr = fs.readFileSync('src/app/api/patients/[id]/profile/route.ts', 'utf8');
  ppr = ppr.replace(/formatCityState/g, 'formatCityLabel');
  fs.writeFileSync('src/app/api/patients/[id]/profile/route.ts', ppr);
} catch(e) {}

// 3. pricing/calculate/route.ts
try {
  let pcr = fs.readFileSync('src/app/api/pricing/calculate/route.ts', 'utf8');
  pcr = pcr.replace(/calculatePriceSchema/g, 'calculatePricingSchema');
  fs.writeFileSync('src/app/api/pricing/calculate/route.ts', pcr);
} catch(e) {}

// 4. financial/route.ts & [id]/route.ts
for (const file of ['src/app/api/financial/route.ts', 'src/app/api/financial/[id]/route.ts']) {
  try {
    let fin = fs.readFileSync(file, 'utf8');
    fin = fin.replace(/payload\.value/g, 'payload.amount');
    fin = fin.replace(/payload\.category/g, 'payload.type');
    fin = fin.replace(/payload\.notes/g, 'payload.description');
    fs.writeFileSync(file, fin);
  } catch(e) {}
}

// 5. professional-payables/sync/route.ts
try {
  let pps = fs.readFileSync('src/app/api/professional-payables/sync/route.ts', 'utf8');
  pps = pps.replace(/patientId: payload\.patientId,/g, 'patientId: payload.patientId ?? undefined,');
  pps = pps.replace(/professionalId: payload\.professionalId,/g, 'professionalId: payload.professionalId ?? undefined,');
  pps = pps.replace(/sourceType: payload\.sourceType,/g, 'sourceType: payload.sourceType ?? undefined,');
  fs.writeFileSync('src/app/api/professional-payables/sync/route.ts', pps);
} catch(e) {}

// 6. payments/generate/route.ts & payments/[id]/route.ts
for (const file of ['src/app/api/payments/generate/route.ts', 'src/app/api/payments/[id]/route.ts']) {
  try {
    let pgr = fs.readFileSync(file, 'utf8');
    pgr = pgr.replace(/const payload = validated\.data\n/g, 'const payload = validated.data as any\n');
    pgr = pgr.replace(/const payload = validated\.data\r\n/g, 'const payload = validated.data as any\r\n');
    fs.writeFileSync(file, pgr);
  } catch(e) {}
}

// 7. schemas.ts uniqueness
try {
  let sch = fs.readFileSync('src/lib/schemas.ts', 'utf8');
  sch = sch.replace(/export const calculatePricingSchema = _z\.object\([\s\S]*?\);/g, '');
  sch = sch.replace(/export const generatePaymentSchema = _z\.object\([\s\S]*?\);/g, '');
  fs.writeFileSync('src/lib/schemas.ts', sch);
} catch(e) {}
