const fs = require('fs');

const files = [
  'src/app/api/address/cep/route.ts',
  'src/app/api/candidates/[id]/generate-quiz/route.ts',
  'src/app/api/emergency/availability/route.ts',
  'src/app/api/payments/generate/route.ts',
  'src/app/api/payments/route.ts',
  'src/app/api/professionals/[id]/documents/[docId]/route.ts',
  'src/app/api/professionals/[id]/documents/route.ts',
  'src/app/api/service-executions/[id]/route.ts',
  'src/app/api/service-executions/route.ts'
];

for (const file of files) {
  if (fs.existsSync(file)) {
    let content = fs.readFileSync(file, 'utf8');
    content = content.replace(/\\\\\\`/g, '\\`'); // if escaped excessively
    content = content.replace(/\\\\\\\$/g, '\\$');
    content = content.replace(/\\`/g, '\`');
    content = content.replace(/\\\$/g, '$');
    fs.writeFileSync(file, content);
    console.log('Fixed:', file);
  } else {
    console.log('Not found:', file);
  }
}
