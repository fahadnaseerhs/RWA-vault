//! Deterministic conformance hooks, compiled only with `feature = "kat"`.

use crate::mldsa::{MlDsa44Scheme, MlDsa65Scheme};
use crate::slhdsa::{encode_signing_key, SecretSigningKey};
use crate::{
    encapsulate, falcon_keygen, falcon_sign, kem_keygen, keygen, Encapsulation, PqAlgorithm,
    PqError, PrivateKey, PublicKey, Signature, MAX_MESSAGE_BYTES,
};
use slh_dsa::{Sha2_128s, SigningKey, VerifyingKey};

const ML_DSA_SEED_BYTES: usize = 32;
const ML_DSA_RND_BYTES: usize = 32;
const ML_KEM_KEYGEN_SEED_BYTES: usize = 64;
const ML_KEM_M_BYTES: usize = 32;
const SLH_DSA_COMPONENT_BYTES: usize = 16;
const SLH_DSA_SEED_BYTES: usize = 3 * SLH_DSA_COMPONENT_BYTES;
const SLH_DSA_PUBLIC_KEY_BYTES: usize = 32;
const SLH_DSA_SIGNATURE_BYTES: usize = 7_856;
/// FIPS 204 and FIPS 205 both cap the context string at 255 bytes.
const MAX_CONTEXT_BYTES: usize = 255;
/// One 48-byte draw in the vendored Falcon `crypto_sign_keypair`.
const FALCON_KEYGEN_ENTROPY_BYTES: usize = 48;
/// A 40-byte nonce draw, then a 48-byte signing-seed draw.
const FALCON_SIGN_ENTROPY_BYTES: usize = 40 + 48;

/// Deterministically generate a conformance key pair.
///
/// Falcon is excluded because it has no seed in the ACVP sense: its Round 3 KAT
/// supplies raw DRBG output, which [`falcon_keygen_from_entropy`] takes instead.
pub fn keygen_from_seed(
    algorithm: PqAlgorithm,
    seed: &[u8],
) -> Result<(PublicKey, PrivateKey), PqError> {
    match algorithm {
        PqAlgorithm::MlDsa44 | PqAlgorithm::MlDsa65 => {
            if seed.len() != ML_DSA_SEED_BYTES {
                return Err(PqError::MalformedKey);
            }
            crate::rng::with_kat_entropy(seed, || keygen(algorithm))?.map(|pair| pair.into_parts())
        }
        PqAlgorithm::MlKem768 | PqAlgorithm::MlKem1024 => {
            if seed.len() != ML_KEM_KEYGEN_SEED_BYTES {
                return Err(PqError::MalformedKey);
            }
            crate::rng::with_kat_entropy(seed, || kem_keygen(algorithm))?
                .map(|pair| pair.into_parts())
        }
        PqAlgorithm::SlhDsaSha2_128s => {
            if seed.len() != SLH_DSA_SEED_BYTES {
                return Err(PqError::MalformedKey);
            }
            let signing_key = SecretSigningKey::new(SigningKey::<Sha2_128s>::slh_keygen_internal(
                &seed[..SLH_DSA_COMPONENT_BYTES],
                &seed[SLH_DSA_COMPONENT_BYTES..2 * SLH_DSA_COMPONENT_BYTES],
                &seed[2 * SLH_DSA_COMPONENT_BYTES..],
            ));
            Ok((
                PublicKey::for_algorithm(algorithm, signing_key.as_ref().to_bytes().to_vec()),
                PrivateKey::for_algorithm(algorithm, encode_signing_key(&signing_key)),
            ))
        }
        PqAlgorithm::Falcon512 => Err(PqError::UnsupportedAlgorithm),
    }
}

/// Deterministically sign with the ACVP-provided context and randomizer.
///
/// The context exists only here. The production API fixes it to empty
/// (ADR 0006 section 3), but almost every ACVP case carries a non-empty one.
pub fn sign_deterministic(
    algorithm: PqAlgorithm,
    private_key: &PrivateKey,
    message: &[u8],
    context: &[u8],
    randomizer: &[u8],
) -> Result<Signature, PqError> {
    if context.len() > MAX_CONTEXT_BYTES {
        return Err(PqError::InternalError);
    }
    if message.len() > MAX_MESSAGE_BYTES {
        return Err(PqError::MessageTooLong);
    }
    if private_key.algorithm().is_some_and(|tag| tag != algorithm) {
        return Err(PqError::AlgorithmKeyMismatch);
    }

    match algorithm {
        PqAlgorithm::MlDsa44 | PqAlgorithm::MlDsa65 => {
            if randomizer.len() != ML_DSA_RND_BYTES {
                return Err(PqError::MalformedSignature);
            }
            crate::rng::with_kat_entropy(randomizer, || {
                if algorithm == PqAlgorithm::MlDsa44 {
                    MlDsa44Scheme::sign_ctx(private_key, message, context)
                } else {
                    MlDsa65Scheme::sign_ctx(private_key, message, context)
                }
            })?
        }
        PqAlgorithm::SlhDsaSha2_128s => {
            if private_key.len() != 64 {
                return Err(PqError::MalformedKey);
            }
            if randomizer.len() != SLH_DSA_COMPONENT_BYTES {
                return Err(PqError::MalformedSignature);
            }
            let signing_key = SecretSigningKey::new(
                SigningKey::<Sha2_128s>::try_from(private_key.as_bytes())
                    .map_err(|_| PqError::MalformedKey)?,
            );
            let signature = signing_key
                .try_sign_with_context(message, context, Some(randomizer))
                .map_err(|_| PqError::InternalError)?;
            Ok(Signature::for_algorithm(
                algorithm,
                signature.to_bytes().to_vec(),
            ))
        }
        PqAlgorithm::Falcon512 | PqAlgorithm::MlKem768 | PqAlgorithm::MlKem1024 => {
            Err(PqError::UnsupportedAlgorithm)
        }
    }
}

/// Verify under an explicit context string, for ACVP `sigVer` only.
///
/// Mirrors the production `verify` contract: `Ok(false)` for a well-formed
/// signature that does not match, an error only for malformed input.
pub fn kat_verify_with_context(
    algorithm: PqAlgorithm,
    public_key: &PublicKey,
    message: &[u8],
    context: &[u8],
    signature: &Signature,
) -> Result<bool, PqError> {
    if context.len() > MAX_CONTEXT_BYTES {
        return Err(PqError::InternalError);
    }
    if public_key.algorithm().is_some_and(|tag| tag != algorithm)
        || signature.algorithm().is_some_and(|tag| tag != algorithm)
    {
        return Err(PqError::AlgorithmKeyMismatch);
    }

    match algorithm {
        PqAlgorithm::MlDsa44 => MlDsa44Scheme::verify_ctx(public_key, message, context, signature),
        PqAlgorithm::MlDsa65 => MlDsa65Scheme::verify_ctx(public_key, message, context, signature),
        PqAlgorithm::SlhDsaSha2_128s => {
            if public_key.len() != SLH_DSA_PUBLIC_KEY_BYTES {
                return Err(PqError::MalformedKey);
            }
            if signature.len() != SLH_DSA_SIGNATURE_BYTES {
                return Err(PqError::MalformedSignature);
            }
            if message.len() > MAX_MESSAGE_BYTES {
                return Err(PqError::MessageTooLong);
            }
            let verifying_key = VerifyingKey::<Sha2_128s>::try_from(public_key.as_bytes())
                .map_err(|_| PqError::MalformedKey)?;
            let parsed = slh_dsa::Signature::<Sha2_128s>::try_from(signature.as_bytes())
                .map_err(|_| PqError::MalformedSignature)?;
            Ok(verifying_key
                .try_verify_with_context(message, context, &parsed)
                .is_ok())
        }
        PqAlgorithm::Falcon512 | PqAlgorithm::MlKem768 | PqAlgorithm::MlKem1024 => {
            Err(PqError::UnsupportedAlgorithm)
        }
    }
}

/// Generate a Falcon key pair from raw DRBG output (one 48-byte draw).
///
/// The DRBG itself stays in `native/tests/` (ADR 0007): this takes bytes only.
pub fn falcon_keygen_from_entropy(entropy: &[u8]) -> Result<(PublicKey, PrivateKey), PqError> {
    if entropy.len() != FALCON_KEYGEN_ENTROPY_BYTES {
        return Err(PqError::MalformedKey);
    }
    let pair = crate::rng::with_kat_entropy(entropy, falcon_keygen)??;
    Ok((
        pair.public_key().clone(),
        PrivateKey::for_algorithm(
            PqAlgorithm::Falcon512,
            pair.private_key().as_bytes().to_vec(),
        ),
    ))
}

/// Sign with Falcon from raw DRBG output (40-byte nonce, then 48-byte seed).
pub fn falcon_sign_from_entropy(
    private_key: &PrivateKey,
    message: &[u8],
    entropy: &[u8],
) -> Result<Signature, PqError> {
    if private_key
        .algorithm()
        .is_some_and(|tag| tag != PqAlgorithm::Falcon512)
    {
        return Err(PqError::AlgorithmKeyMismatch);
    }
    if entropy.len() != FALCON_SIGN_ENTROPY_BYTES {
        return Err(PqError::MalformedSignature);
    }
    crate::rng::with_kat_entropy(entropy, || falcon_sign(private_key, message))?
}

/// Deterministically encapsulate with the ACVP-provided `m` value.
pub fn encapsulate_with_m(
    algorithm: PqAlgorithm,
    public_key: &PublicKey,
    message: &[u8],
) -> Result<Encapsulation, PqError> {
    if !matches!(algorithm, PqAlgorithm::MlKem768 | PqAlgorithm::MlKem1024) {
        return Err(PqError::UnsupportedAlgorithm);
    }
    if message.len() != ML_KEM_M_BYTES {
        return Err(PqError::MalformedCiphertext);
    }
    crate::rng::with_kat_entropy(message, || encapsulate(algorithm, public_key))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{decapsulate, verify};

    #[test]
    fn ml_dsa_hooks_are_repeatable() {
        let seed = [0x11; ML_DSA_SEED_BYTES];
        let rnd = [0x22; ML_DSA_RND_BYTES];
        let (pk1, sk1) = keygen_from_seed(PqAlgorithm::MlDsa44, &seed).expect("first keygen");
        let (pk2, sk2) = keygen_from_seed(PqAlgorithm::MlDsa44, &seed).expect("second keygen");
        assert_eq!(pk1, pk2);
        assert_eq!(sk1.as_bytes(), sk2.as_bytes());

        let sig1 = sign_deterministic(PqAlgorithm::MlDsa44, &sk1, b"kat", b"", &rnd)
            .expect("first signature");
        let sig2 = sign_deterministic(PqAlgorithm::MlDsa44, &sk2, b"kat", b"", &rnd)
            .expect("second signature");
        assert_eq!(sig1, sig2);
        assert_eq!(verify(PqAlgorithm::MlDsa44, &pk1, b"kat", &sig1), Ok(true));
    }

    #[test]
    fn context_is_bound_and_empty_context_is_the_production_path() {
        let rnd = [0x22; ML_DSA_RND_BYTES];
        for algorithm in [PqAlgorithm::MlDsa44, PqAlgorithm::MlDsa65] {
            let (pk, sk) = keygen_from_seed(algorithm, &[0x11; 32]).expect("keygen");
            let bound = sign_deterministic(algorithm, &sk, b"kat", b"ctx", &rnd).expect("sign");
            let check =
                |context: &[u8]| kat_verify_with_context(algorithm, &pk, b"kat", context, &bound);
            assert_eq!(check(b"ctx"), Ok(true));
            assert_eq!(check(b"ctX"), Ok(false));
            assert_eq!(verify(algorithm, &pk, b"kat", &bound), Ok(false));
            assert_eq!(check(&[0; 256]), Err(PqError::InternalError));
            assert_eq!(
                sign_deterministic(algorithm, &sk, b"kat", &[0; 256], &rnd),
                Err(PqError::InternalError)
            );
        }
    }

    #[test]
    fn falcon_hooks_are_repeatable_and_length_checked() {
        let (pk, sk) = falcon_keygen_from_entropy(&[0x55; 48]).expect("first keygen");
        let (pk2, sk2) = falcon_keygen_from_entropy(&[0x55; 48]).expect("second keygen");
        assert_eq!(pk, pk2);
        assert_eq!(sk.as_bytes(), sk2.as_bytes());
        let first = falcon_sign_from_entropy(&sk, b"kat", &[0x66; 88]).expect("first signature");
        let second = falcon_sign_from_entropy(&sk, b"kat", &[0x66; 88]).expect("second signature");
        assert_eq!(first, second);
        assert_eq!(&first.as_bytes()[1..41], &[0x66; 40]);
        assert_eq!(
            verify(PqAlgorithm::Falcon512, &pk, b"kat", &first),
            Ok(true)
        );
        for length in [47, 49] {
            assert!(matches!(
                falcon_keygen_from_entropy(&vec![0; length]),
                Err(PqError::MalformedKey)
            ));
        }
        for length in [87, 89] {
            assert_eq!(
                falcon_sign_from_entropy(&sk, b"kat", &vec![0; length]),
                Err(PqError::MalformedSignature)
            );
        }
    }

    #[test]
    fn ml_kem_hooks_are_repeatable() {
        let seed = [0x33; ML_KEM_KEYGEN_SEED_BYTES];
        let message = [0x44; ML_KEM_M_BYTES];
        let (pk, sk) = keygen_from_seed(PqAlgorithm::MlKem768, &seed).expect("keygen");
        let first =
            encapsulate_with_m(PqAlgorithm::MlKem768, &pk, &message).expect("first encapsulation");
        let second =
            encapsulate_with_m(PqAlgorithm::MlKem768, &pk, &message).expect("second encapsulation");
        assert_eq!(first.ciphertext(), second.ciphertext());
        assert_eq!(
            first.shared_secret().as_bytes(),
            second.shared_secret().as_bytes()
        );
        let receiver =
            decapsulate(PqAlgorithm::MlKem768, &sk, first.ciphertext()).expect("decapsulation");
        assert_eq!(receiver.as_bytes(), first.shared_secret().as_bytes());

        let bad_pk = PublicKey::new(vec![0xff; pk.len()]);
        assert_eq!(
            encapsulate_with_m(PqAlgorithm::MlKem768, &bad_pk, &message).err(),
            Some(PqError::MalformedKey)
        );
    }
}
