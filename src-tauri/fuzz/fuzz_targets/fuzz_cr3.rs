#![no_main]
use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    let _ = kaona_darkroom_lib::cr3_lrcat::parse_cr3_bytes(data);
});
