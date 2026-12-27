//! ACVP JSON: joins a prompt with its expected results and selects our groups.

use super::{hex, read_fetched};
use serde_json::Value;
use std::collections::BTreeMap;

/// One test case: the prompt and expected objects sharing a `tgId` and `tcId`.
pub struct Case {
    pub id: String,
    pub prompt: Value,
    pub expected: Value,
}

impl Case {
    pub fn input(&self, name: &str) -> Vec<u8> {
        field(&self.id, &self.prompt, name)
    }

    pub fn output(&self, name: &str) -> Vec<u8> {
        field(&self.id, &self.expected, name)
    }

    pub fn test_passed(&self) -> bool {
        self.expected["testPassed"]
            .as_bool()
            .unwrap_or_else(|| panic!("{}: expected result has no testPassed", self.id))
    }
}

fn field(id: &str, object: &Value, name: &str) -> Vec<u8> {
    hex::decode(
        object[name]
            .as_str()
            .unwrap_or_else(|| panic!("{id}: missing field `{name}`")),
    )
}

pub struct Group {
    pub set: String,
    pub id: u64,
    pub meta: Value,
    pub cases: Vec<Case>,
}

impl Group {
    pub fn text(&self, name: &str) -> &str {
        self.meta[name].as_str().unwrap_or("")
    }

    pub fn deterministic(&self) -> bool {
        self.meta["deterministic"]
            .as_bool()
            .unwrap_or_else(|| panic!("{} group {}: no `deterministic`", self.set, self.id))
    }

    /// Why this group is outside M1's interface, or `None` if it must run.
    ///
    /// Only pure, external-interface signing exists in M1 (ADR 0006 section 3).
    pub fn signature_skip_reason(&self) -> Option<&'static str> {
        match (self.text("signatureInterface"), self.text("preHash")) {
            ("external", "pure") => None,
            ("external", "preHash") => Some("pre-hash mode: M1 has no such API"),
            ("internal", _) => Some("internal interface: M1 has no such API"),
            other => panic!(
                "{} group {}: unknown interface {other:?}",
                self.set, self.id
            ),
        }
    }
}

fn index(value: &Value, key: &str) -> u64 {
    value[key]
        .as_u64()
        .unwrap_or_else(|| panic!("ACVP object has no integer `{key}`"))
}

fn array<'a>(value: &'a Value, key: &str) -> &'a Vec<Value> {
    value[key]
        .as_array()
        .unwrap_or_else(|| panic!("ACVP object has no array `{key}`"))
}

/// Join two parsed documents. A case without a partner on either side panics.
pub fn join(set: &str, prompt: &Value, expected: &Value) -> Vec<Group> {
    let mut results: BTreeMap<(u64, u64), &Value> = BTreeMap::new();
    for group in array(expected, "testGroups") {
        for case in array(group, "tests") {
            let key = (index(group, "tgId"), index(case, "tcId"));
            assert!(
                results.insert(key, case).is_none(),
                "{set}: duplicate expected result {key:?}"
            );
        }
    }

    let groups = array(prompt, "testGroups")
        .iter()
        .map(|group| {
            let group_id = index(group, "tgId");
            let cases = array(group, "tests")
                .iter()
                .map(|case| {
                    let key = (group_id, index(case, "tcId"));
                    Case {
                        id: format!("{set}/tg{}/tc{}", key.0, key.1),
                        prompt: case.clone(),
                        expected: results
                            .remove(&key)
                            .unwrap_or_else(|| panic!("{set}: no expected result for {key:?}"))
                            .clone(),
                    }
                })
                .collect();
            let mut meta = group.clone();
            meta.as_object_mut().expect("group object").remove("tests");
            Group {
                set: set.to_string(),
                id: group_id,
                meta,
                cases,
            }
        })
        .collect();
    assert!(
        results.is_empty(),
        "{set}: expected results without a prompt: {:?}",
        results.keys().collect::<Vec<_>>()
    );
    groups
}

pub fn load(set: &str) -> Vec<Group> {
    let read = |name: &str| -> Value {
        serde_json::from_str(&read_fetched(&format!("acvp/{set}/{name}.json")))
            .unwrap_or_else(|error| panic!("{set}/{name}.json: {error}"))
    };
    join(set, &read("prompt"), &read("expectedResults"))
}
