import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { encryptMerchantWalletSecret, decryptMerchantWalletSecret } from "../src/commercial-wallet-secrets.mjs";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const merchantId = "merchant-company-001";
const secret = "partner-wallet-api-secret-0123456789";
const key1 = Buffer.alloc(32, 7).toString("base64");
const key2 = Buffer.alloc(32, 9).toString("base64");
const env = {
  COMMERCIAL_MERCHANT_ENCRYPTION_KEY_VERSION: "v1",
  COMMERCIAL_MERCHANT_ENCRYPTION_KEYS_JSON: JSON.stringify({ v1: key1, v2: key2 })
};

test("encrypts merchant credentials with AES-GCM and decrypts only for the same merchant", async () => {
  const encrypted = await encryptMerchantWalletSecret({ merchantId, secret, env });
  assert.equal(encrypted.keyVersion, "v1");
  assert.notEqual(encrypted.ciphertext, secret);
  assert.match(encrypted.ciphertext, /^sov1\.v1\./);
  assert.equal(await decryptMerchantWalletSecret({ merchantId, ...encrypted, env }), secret);
  await assert.rejects(
    () => decryptMerchantWalletSecret({ merchantId: "merchant-other-002", ...encrypted, env }),
    error => error.code === "merchant_secret_decryption_failed"
  );
});

test("uses a fresh random IV for each encryption", async () => {
  const a = await encryptMerchantWalletSecret({ merchantId, secret, env });
  const b = await encryptMerchantWalletSecret({ merchantId, secret, env });
  assert.notEqual(a.ciphertext, b.ciphertext);
});

test("supports key rotation while retaining old keys for decryption", async () => {
  const old = await encryptMerchantWalletSecret({ merchantId, secret, env });
  const rotatedEnv = { ...env, COMMERCIAL_MERCHANT_ENCRYPTION_KEY_VERSION: "v2" };
  const rotated = await encryptMerchantWalletSecret({ merchantId, secret, env: rotatedEnv });
  assert.equal(rotated.keyVersion, "v2");
  assert.equal(await decryptMerchantWalletSecret({ merchantId, ...old, env: rotatedEnv }), secret);
  assert.equal(await decryptMerchantWalletSecret({ merchantId, ...rotated, env: rotatedEnv }), secret);
});

test("rejects malformed or unavailable key material", async () => {
  await assert.rejects(
    () => encryptMerchantWalletSecret({ merchantId, secret, env: { ...env, COMMERCIAL_MERCHANT_ENCRYPTION_KEYS_JSON: "{}" } }),
    error => error.code === "merchant_encryption_key_version_unavailable"
  );
  await assert.rejects(
    () => encryptMerchantWalletSecret({ merchantId, secret, env: { ...env, COMMERCIAL_MERCHANT_ENCRYPTION_KEYS_JSON: JSON.stringify({ v1: "bad" }) } }),
    error => error.code === "merchant_encryption_key_invalid"
  );
});

test("rejects ciphertext tampering and mismatched key version", async () => {
  const encrypted = await encryptMerchantWalletSecret({ merchantId, secret, env });
  const [prefix, version, encoded] = encrypted.ciphertext.split(".");
  const bytes = Buffer.from(encoded, "base64");
  bytes[bytes.length - 1] ^= 1;
  const tampered = { ...encrypted, ciphertext: prefix + "." + version + "." + bytes.toString("base64") };
  await assert.rejects(
    () => decryptMerchantWalletSecret({ merchantId, ...tampered, env }),
    error => error.code === "merchant_secret_decryption_failed"
  );
  await assert.rejects(
    () => decryptMerchantWalletSecret({ merchantId, ciphertext: encrypted.ciphertext, keyVersion: "v2", env }),
    error => error.code === "merchant_secret_ciphertext_invalid"
  );
});
