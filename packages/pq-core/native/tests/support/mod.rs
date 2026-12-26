//! Shared conformance support (T4). Test tree only: nothing here may move to `src/`.
#![allow(dead_code)] // Each test binary uses a different subset.

pub mod acvp;
pub mod cases;
pub mod drbg;
pub mod falcon_kat;
#[cfg(feature = "kat")]
pub mod golden;
pub mod hex;
pub mod results;
#[cfg(feature = "kat")]
pub mod signature_acvp;

use std::path::PathBuf;

/// `packages/pq-core`.
pub fn package_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")
}

/// Read a fetched vector file. Absent vectors fail the run: they never skip it.
pub fn read_fetched(relative: &str) -> String {
    let path = package_root().join("vectors/fetched").join(relative);
    std::fs::read_to_string(&path).unwrap_or_else(|error| {
        panic!(
            "cannot read {}: {error}\nrun `node scripts/fetch-vectors.mjs` in packages/pq-core",
            path.display()
        )
    })
}

/// Map in input order across the available cores.
pub fn parallel<I: Sync, T: Send>(items: &[I], work: impl Fn(&I) -> T + Sync) -> Vec<T> {
    let workers = std::thread::available_parallelism().map_or(1, usize::from);
    let chunk = items.len().div_ceil(workers).max(1);
    let work = &work;
    std::thread::scope(|scope| {
        let handles: Vec<_> = items
            .chunks(chunk)
            .map(|part| scope.spawn(move || part.iter().map(work).collect::<Vec<T>>()))
            .collect();
        handles
            .into_iter()
            .flat_map(|handle| handle.join().expect("conformance worker panicked"))
            .collect()
    })
}
