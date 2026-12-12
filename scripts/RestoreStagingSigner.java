import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.cert.Certificate;
import java.util.Arrays;
import java.util.HexFormat;

/** Normalize only a pinned, usable staging key. Never print aliases, passwords or key bytes. */
class RestoreStagingSigner {
    public static void main(String[] args) {
        String store = System.getenv("KEY_PASSWORD");
        String entry = System.getenv("KEY_ENTRY_PASSWORD");
        if (args.length != 3 || !args[2].matches("[a-f0-9]{40}") || store == null || store.isEmpty()) {
            fail("MISSING_REQUIRED_INPUT");
            return;
        }
        char[] storePassword = store.toCharArray();
        char[] entryPassword = entry == null || entry.isEmpty() ? storePassword : entry.toCharArray();
        try {
            recover(Path.of(args[0]), Path.of(args[1]), args[2], storePassword, entryPassword);
        } finally {
            Arrays.fill(storePassword, '\0');
            Arrays.fill(entryPassword, '\0');
        }
    }

    static void recover(Path source, Path output, String expected, char[] storePassword, char[] entryPassword) {
        KeyStore in;
        try {
            // Java probes and opens the real format, rather than relying on file extension.
            in = KeyStore.getInstance(source.toFile(), storePassword);
        } catch (Exception ignored) {
            fail("STORE_FORMAT_OR_PASSWORD_INVALID");
            return;
        }

        boolean pinnedCertificateFound = false;
        boolean privateEntryFound = false;
        try {
            for (String alias : java.util.Collections.list(in.aliases())) {
                Certificate certificate = in.getCertificate(alias);
                if (certificate == null) continue;
                String candidate = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-1")
                        .digest(certificate.getEncoded()));
                if (!expected.equals(candidate)) continue;
                pinnedCertificateFound = true;
                if (!in.isKeyEntry(alias)) continue;
                privateEntryFound = true;

                PrivateKey key;
                try {
                    var candidateKey = in.getKey(alias, entryPassword);
                    if (!(candidateKey instanceof PrivateKey privateKey)) continue;
                    key = privateKey;
                } catch (Exception ignored) {
                    continue;
                }
                if (!verifyKeyPair(key, certificate)) continue;
                Certificate[] chain = in.getCertificateChain(alias);
                if (chain == null || chain.length == 0) continue;

                KeyStore normalized = KeyStore.getInstance("PKCS12");
                normalized.load(null, storePassword);
                normalized.setKeyEntry("sharika-staging", key, storePassword, chain);
                try (var out = Files.newOutputStream(output, StandardOpenOption.CREATE_NEW,
                        StandardOpenOption.WRITE)) {
                    normalized.store(out, storePassword);
                }
                System.out.println("STAGING_SIGNER_CHECK: EXACT_PRIVATE_KEY_VERIFIED");
                return;
            }
        } catch (Exception ignored) {
            fail("KEY_VALIDATION_OR_REPACK_FAILED");
            return;
        }
        fail(!pinnedCertificateFound ? "REGISTERED_CERTIFICATE_NOT_PRESENT"
                : !privateEntryFound ? "REGISTERED_CERTIFICATE_HAS_NO_PRIVATE_ENTRY"
                : "REGISTERED_PRIVATE_KEY_UNUSABLE_OR_PASSWORD_INVALID");
    }

    private static boolean verifyKeyPair(PrivateKey key, Certificate certificate) throws Exception {
        String algorithm = switch (key.getAlgorithm()) {
            case "RSA" -> "SHA256withRSA";
            case "EC" -> "SHA256withECDSA";
            case "DSA" -> "SHA256withDSA";
            default -> throw new IllegalArgumentException();
        };
        byte[] challenge = "sharika-staging-key-check-v1".getBytes(StandardCharsets.US_ASCII);
        Signature signature = Signature.getInstance(algorithm);
        signature.initSign(key);
        signature.update(challenge);
        byte[] proof = signature.sign();
        signature.initVerify(certificate);
        signature.update(challenge);
        return signature.verify(proof);
    }

    private static void fail(String code) {
        System.out.println("STAGING_SIGNER_CHECK: " + code);
        System.exit(1);
    }
}
