// Server-only AES-256-GCM envelope encryption for merchant wallet credentials.
// Required Worker secrets:
//   COMMERCIAL_MERCHANT_ENCRYPTION_KEYS_JSON = JSON object { "v1": "<base64-32-byte-key>", ... }
//   COMMERCIAL_MERCHANT_ENCRYPTION_KEY_VERSION = active key version.
// Keep old key versions in the JSON map until all stored credentials are re-encrypted.
// Never expose this module or its environment values to clients.

const encoder = new TextEncoder();
const DECODER = new TextDecoder("utf-8", { fatal: true });
const VERSION_RE = /^[A-Za-z0-9._-]{1,32}$/;
const MERCHANT_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$/;
const SECRET_RE = /^[A-Za-z0-9._~+\/-]{32,256}$/;
const PREFIX = "sov1";

function fail(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function decodeBase64(value) {
  if (typeof value !== "string" || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw fail("merchant_encryption_key_invalid");
  }
  let binary;
  try { binary = atob(value); } catch { throw fail("merchant_encryption_key_invalid"); }
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  if (bytes.length !== 32) throw fail("merchant_encryption_key_invalid");
  return bytes;
}

function keyRing(env) {
  let parsed;
  try { parsed = JSON.parse(env?.COMMERCIAL_MERCHANT_ENCRYPTION_KEYS_JSON || ""); }
  catch { throw fail("merchant_encryption_keyring_unavailable"); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw fail("merchant_encryption_keyring_unavailable");
  }
  return parsed;
}

async function importAesKey(env, version) {
  if (!VERSION_RE.test(version || "")) throw fail("merchant_encryption_key_version_invalid");
  const encoded = keyRing(env)[version];
  if (typeof encoded !== "string") throw fail("merchant_encryption_key_version_unavailable");
  return crypto.subtle.importKey("raw", decodeBase64(encoded), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

function associatedData(merchantId, version) {
  return encoder.encode("soverix:commercial-wallet:" + version + ":" + merchantId);
}

function toBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value) {
  try {
    if (typeof value !== "string" || value.length > 4096) throw new Error("invalid");
    const binary = atob(value);
    return Uint8Array.from(binary, char => char.charCodeAt(0));
  } catch {
    throw fail("merchant_secret_ciphertext_invalid");
  }
}

export async function encryptMerchantWalletSecret({ merchantId, secret, env }) {
  if (!MERCHANT_RE.test(merchantId || "")) throw fail("merchant_id_invalid");
  if (!SECRET_RE.test(secret || "")) throw fail("merchant_wallet_secret_invalid");
  const version = env?.COMMERCIAL_MERCHANT_ENCRYPTION_KEY_VERSION;
  if (!VERSION_RE.test(version || "")) throw fail("merchant_encryption_active_key_version_invalid");
  const key = await importAesKey(env, version);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: associatedData(merchantId, version), tagLength: 128 },
    key,
    encoder.encode(secret)
  ));
  const packed = new Uint8Array(iv.length + encrypted.length);
  packed.set(iv, 0);
  packed.set(encrypted, iv.length);
  return Object.freeze({ ciphertext: PREFIX + "." + version + "." + toBase64(packed), keyVersion: version });
}

export async function decryptMerchantWalletSecret({ merchantId, ciphertext, keyVersion, env }) {
  if (!MERCHANT_RE.test(merchantId || "")) throw fail("merchant_id_invalid");
  if (!VERSION_RE.test(keyVersion || "")) throw fail("merchant_encryption_key_version_invalid");
  if (typeof ciphertext !== "string") throw fail("merchant_secret_ciphertext_invalid");
  const parts = ciphertext.split(".");
  if (parts.length !== 3 || parts[0] !== PREFIX || parts[1] !== keyVersion) {
    throw fail("merchant_secret_ciphertext_invalid");
  }
  const packed = fromBase64(parts[2]);
  if (packed.length < 12 + 16) throw fail("merchant_secret_ciphertext_invalid");
  const iv = packed.slice(0, 12);
  const encrypted = packed.slice(12);
  const key = await importAesKey(env, keyVersion);
  let plaintext;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: associatedData(merchantId, keyVersion), tagLength: 128 },
      key,
      encrypted
    );
  } catch {
    throw fail("merchant_secret_decryption_failed");
  }
  const secret = DECODER.decode(plaintext);
  if (!SECRET_RE.test(secret)) throw fail("merchant_secret_plaintext_invalid");
  return secret;
}
