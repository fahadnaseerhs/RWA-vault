//! Cases handed to the differential oracle, which runs as a separate process.
//!
//! One line per case in the oracle's `scheme|name=hex` format. `expect` is OUR
//! build's verdict, so the oracle checks agreement, not just validity.
//! Only results with one right answer are compared (ADR 0032).

use super::hex;
use std::path::PathBuf;

#[derive(Default)]
pub struct OracleCases(Vec<String>);

impl OracleCases {
    pub fn signature(
        &mut self,
        scheme: &str,
        public_key: &[u8],
        message: &[u8],
        context: &[u8],
        signature: &[u8],
        our_verdict: bool,
    ) {
        self.0.push(format!(
            "{scheme}|pk={}|msg={}|ctx={}|sig={}|expect={:02x}",
            hex::encode(public_key),
            hex::encode(message),
            hex::encode(context),
            hex::encode(signature),
            u8::from(our_verdict)
        ));
    }

    pub fn decapsulation(&mut self, scheme: &str, sk: &[u8], ct: &[u8], our_secret: &[u8]) {
        self.0.push(format!(
            "{scheme}|sk={}|ct={}|ss={}",
            hex::encode(sk),
            hex::encode(ct),
            hex::encode(our_secret)
        ));
    }

    pub fn write(self, runner: &str) {
        assert!(!self.0.is_empty(), "{runner}: no oracle cases");
        let directory = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/differential");
        std::fs::create_dir_all(&directory).expect("create target/differential");
        std::fs::write(
            directory.join(format!("cases-{runner}.txt")),
            self.0.join("\n") + "\n",
        )
        .expect("write oracle cases");
    }
}
