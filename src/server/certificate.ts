import { spawnSync } from 'node:child_process';
import { X509Certificate, createPrivateKey, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import forge from 'node-forge';
import { must } from '../shared/must.js';

const YEARS_VALID = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface Certificate {
  key: string;
  cert: string;
  /** Certificate the user can trust once, to remove the browser's warning. */
  caFile: string;
  /** Identifies the authority in the Windows certificate store. */
  caThumbprint: string;
}

/** Prepares a certificate with the fields that every certificate needs. */
function build(name: string, publicKey: forge.pki.PublicKey): forge.pki.Certificate {
  const cert = forge.pki.createCertificate();
  cert.publicKey = publicKey;
  cert.serialNumber = `00${randomBytes(16).toString('hex')}`;
  cert.validity.notBefore = new Date(Date.now() - DAY_MS);
  cert.validity.notAfter = new Date(Date.now() + YEARS_VALID * 365 * DAY_MS);
  cert.setSubject([{ name: 'commonName', value: name }]);
  return cert;
}

/**
 * Makes a certificate for this computer only, signed by a one-time authority.
 * The authority's private key is never saved, so trusting it cannot be misused
 * to impersonate other websites.
 */
function create(): { key: string; cert: string; ca: string } {
  const authorityKeys = forge.pki.rsa.generateKeyPair(2048);
  const authority = build('Local AI Agent', authorityKeys.publicKey);
  authority.setIssuer(authority.subject.attributes);
  authority.setExtensions([
    { name: 'basicConstraints', cA: true, pathLenConstraint: 0, critical: true },
    { name: 'keyUsage', keyCertSign: true, critical: true },
    { name: 'subjectKeyIdentifier' },
  ]);
  authority.sign(authorityKeys.privateKey, forge.md.sha256.create());

  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = build('localhost', keys.publicKey);
  cert.setIssuer(authority.subject.attributes);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false, critical: true },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
    { name: 'extKeyUsage', serverAuth: true },
    { name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }, { type: 7, ip: '127.0.0.1' }] },
  ]);
  cert.sign(authorityKeys.privateKey, forge.md.sha256.create());
  return {
    key: forge.pki.privateKeyToPem(keys.privateKey),
    cert: forge.pki.certificateToPem(cert),
    ca: forge.pki.certificateToPem(authority),
  };
}

/** The certificate saved in `dir`, or undefined if there is none that is still usable. */
export function readCertificate(dir: string): Certificate | undefined {
  const read = (name: string) => readFileSync(path.join(dir, name), 'utf8');
  try {
    const [key, cert] = [read('server.key'), read('server.crt')];
    const saved = new X509Certificate(cert);
    const ca = new X509Certificate(read('ca.crt'));
    // An interrupted save can leave files that do not belong together.
    if (!saved.checkPrivateKey(createPrivateKey(key)) || !saved.verify(ca.publicKey)) return undefined;
    if (new Date(saved.validTo).getTime() - Date.now() < 30 * DAY_MS) return undefined;
    return { key, cert, caFile: path.join(dir, 'ca.crt'), caThumbprint: ca.fingerprint.replaceAll(':', '') };
  } catch {
    return undefined;
  }
}

/** Reads the saved certificate, or makes a new one. */
export function loadCertificate(dir: string): Certificate {
  const saved = readCertificate(dir);
  if (saved) return saved;
  const { key, cert, ca } = create();
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'server.key'), key, { mode: 0o600 });
  writeFileSync(path.join(dir, 'server.crt'), cert);
  writeFileSync(path.join(dir, 'ca.crt'), ca);
  return must(readCertificate(dir), 'the new certificate');
}

/** True if this Windows account trusts the certificate, so browsers show no warning. */
export function isTrusted({ caThumbprint }: Certificate): boolean {
  return spawnSync('certutil', ['-user', '-store', 'Root', caThumbprint], { windowsHide: true }).status === 0;
}
