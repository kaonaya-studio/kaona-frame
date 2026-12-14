#![no_main]
use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    let _ = kaona_darkroom_lib::dng::parse_dng_or_tiff_bytes(data);
});
