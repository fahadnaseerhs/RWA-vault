//! NIST's KAT generator: AES-256-CTR-DRBG without a derivation function.
//!
//! Reproduces `randombytes_init` / `randombytes` of the NIST PQC KAT harness. It
//! is test-only by ADR 0007 and is never a source of real randomness.

use aes::cipher::{generic_array::GenericArray, BlockEncrypt, KeyInit};
use aes::Aes256;

pub struct NistDrbg {
    key: [u8; 32],
    v: [u8; 16],
}

impl NistDrbg {
    pub fn new(entropy: &[u8]) -> Self {
        let seed: &[u8; 48] = entropy.try_into().expect("the KAT DRBG seed is 48 bytes");
        let mut drbg = Self {
            key: [0; 32],
            v: [0; 16],
        };
        drbg.update(Some(seed));
        drbg
    }

    fn next_block(&mut self, cipher: &Aes256) -> [u8; 16] {
        self.v = u128::from_be_bytes(self.v).wrapping_add(1).to_be_bytes();
        let mut block = GenericArray::from(self.v);
        cipher.encrypt_block(&mut block);
        block.into()
    }

    fn update(&mut self, provided: Option<&[u8; 48]>) {
        let cipher = Aes256::new(&GenericArray::from(self.key));
        let mut temp = [0u8; 48];
        for chunk in temp.chunks_mut(16) {
            chunk.copy_from_slice(&self.next_block(&cipher));
        }
        if let Some(provided) = provided {
            for (byte, input) in temp.iter_mut().zip(provided) {
                *byte ^= input;
            }
        }
        self.key.copy_from_slice(&temp[..32]);
        self.v.copy_from_slice(&temp[32..]);
    }

    /// One request. The state is updated afterwards, so draw boundaries matter.
    pub fn draw(&mut self, length: usize) -> Vec<u8> {
        let cipher = Aes256::new(&GenericArray::from(self.key));
        let mut out = Vec::with_capacity(length + 16);
        while out.len() < length {
            out.extend_from_slice(&self.next_block(&cipher));
        }
        out.truncate(length);
        self.update(None);
        out
    }

    /// The Falcon signing entropy: a 40-byte request, then a 48-byte request.
    pub fn draw_falcon_signing_entropy(&mut self) -> Vec<u8> {
        let mut entropy = self.draw(40);
        entropy.extend(self.draw(48));
        entropy
    }
}
