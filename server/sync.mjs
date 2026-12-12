import { createHash } from 'node:crypto';
import location from '../cloud/location.json' with {type:'json'};

// Enrollment and changes of the password-bound verifier require Mac approval.
// Keep the service enrollment secret out of the frontend and the repository.
export async function publish(name, data, secret, rotate) {
  if (!secret || !data || !/^[0-9a-f]{64}$/.test(data.proof) || typeof data.blob !== 'string') return 400;
  const owner = createHash('sha256').update('meowteach:v1:'+name.trim().toLowerCase()).digest('hex');
  const headers = {
    Authorization:'Bearer '+data.proof,'X-Owner':owner,'X-Enroll':secret,
    'X-Revision':String(data.revision ?? 0),'Content-Type':'application/octet-stream',
  };
  if (rotate) headers['X-New-Proof']=data.nextProof;
  const response = await fetch(location.endpoint+(rotate ? '/rotate':'/enroll'),{
    method:'POST',headers,body:Buffer.from(data.blob,'base64'),redirect:'error',signal:AbortSignal.timeout(20000),
  });
  return response.status;
}
