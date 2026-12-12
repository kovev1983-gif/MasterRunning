import { randomBytes, randomUUID } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';

export const accessSeconds = 15 * 60;

export function accessTokens(configuredKey) {
  const key = configuredKey ? Buffer.from(configuredKey, 'utf8') : randomBytes(32);
  if (key.byteLength < 32) throw new Error('VIRGIN42_JWT_SECRET должен содержать минимум 32 байта');
  const issuer = 'Virgin42';
  const audience = 'virgin42-mobile';
  return {
    issue(owner, sessionHash) {
      return new SignJWT({ sid: sessionHash })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setIssuer(issuer)
        .setAudience(audience)
        .setSubject(owner)
        .setJti(randomUUID())
        .setIssuedAt()
        .setExpirationTime('15m')
        .sign(key);
    },
    async read(token) {
      if (!token) return null;
      try {
        const { payload } = await jwtVerify(token, key, {
          issuer,
          audience,
          algorithms: ['HS256'],
          typ: 'JWT',
          requiredClaims: ['sub', 'exp', 'iat', 'sid'],
        });
        return typeof payload.sub === 'string' && typeof payload.sid === 'string' ? payload : null;
      } catch {
        return null;
      }
    },
  };
}
