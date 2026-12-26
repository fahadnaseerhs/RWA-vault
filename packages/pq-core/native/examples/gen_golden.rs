//! Writes the Source E golden vectors (S4-10).
//!
//!     cargo run --features kat --example gen_golden -- <output-directory>
//!
//! `vectors/project/v1/` is frozen once merged: a change means a new `v2`.
//! `tests/golden.rs` regenerates the set and fails on any difference.

#[path = "../tests/support/mod.rs"]
mod support;

fn main() -> std::io::Result<()> {
    let directory = std::env::args_os()
        .nth(1)
        .map(std::path::PathBuf::from)
        .expect("usage: gen_golden <output-directory>");
    std::fs::create_dir_all(&directory)?;
    for file in support::golden::build() {
        std::fs::write(directory.join(&file.name), &file.contents)?;
        println!("{}", file.name);
    }
    Ok(())
}
