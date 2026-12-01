import { OAuth2Client } from 'google-auth-library';
import { env } from '../../config/env';

export interface GoogleIdentity {
  googleId: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  picture?: string;
}
export type GoogleVerifier = (idToken: string) => Promise<GoogleIdentity>;

let client: OAuth2Client | undefined;

/** Verifies signature, expiry, issuer and audience of a Google ID token. */
const defaultVerifier: GoogleVerifier = async (idToken) => {
  if (!env.GOOGLE_CLIENT_ID) throw new Error('GOOGLE_CLIENT_ID is not configured');
  client ??= new OAuth2Client(env.GOOGLE_CLIENT_ID);
  const ticket = await client.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_ID });
  const p = ticket.getPayload();
  if (!p || !p.sub || !p.email) throw new Error('Google token is missing required claims');
  return {
    googleId: p.sub,
    email: p.email.toLowerCase(),
    emailVerified: p.email_verified === true,
    fullName: p.name || p.email,
    picture: p.picture,
  };
};

let active: GoogleVerifier = defaultVerifier;
export const getGoogleVerifier = () => active;
/** Test seam: swap the verifier so tests never call Google. */
export function setGoogleVerifier(v: GoogleVerifier | null) {
  active = v ?? defaultVerifier;
}
