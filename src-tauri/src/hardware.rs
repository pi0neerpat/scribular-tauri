pub fn physical_memory_bytes() -> Option<u64> {
    std::process::Command::new("/usr/sbin/sysctl")
        .args(["-n", "hw.memsize"])
        .output()
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .and_then(|s| s.trim().parse().ok())
}

#[cfg(not(feature = "fake-engines"))]
pub(crate) fn is_virtual_mac() -> bool {
    std::process::Command::new("/usr/sbin/sysctl")
        .args(["-n", "kern.hv_vmm_present"])
        .output()
        .is_ok_and(|o| o.status.success() && o.stdout.trim_ascii() == b"1")
}
