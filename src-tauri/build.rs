use std::{env, path::PathBuf, process::Command};

fn main() {
    println!("cargo:rerun-if-changed=native/FileInboxExtractor.m");
    println!("cargo:rerun-if-changed=native/FolderPicker.m");
    println!("cargo:rerun-if-changed=../scripts/build-native.sh");

    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
        let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR"));
        let picker_source = manifest_dir.join("native/FolderPicker.m");
        let picker_object = out_dir.join("FolderPicker.o");
        let picker_library = out_dir.join("libfile_inbox_folder_picker.a");

        let compile_status = Command::new("xcrun")
            .args([
                "clang",
                "-c",
                "-fobjc-arc",
                "-mmacosx-version-min=12.0",
            ])
            .arg(&picker_source)
            .arg("-o")
            .arg(&picker_object)
            .status()
            .expect("failed to compile the native folder picker");
        if !compile_status.success() {
            panic!("failed to compile the native folder picker");
        }

        let archive_status = Command::new("xcrun")
            .args(["ar", "crs"])
            .arg(&picker_library)
            .arg(&picker_object)
            .status()
            .expect("failed to archive the native folder picker");
        if !archive_status.success() {
            panic!("failed to archive the native folder picker");
        }

        println!("cargo:rustc-link-search=native={}", out_dir.display());
        println!("cargo:rustc-link-lib=static=file_inbox_folder_picker");
        println!("cargo:rustc-link-lib=framework=AppKit");
        println!("cargo:rustc-link-lib=framework=Foundation");

        let script = manifest_dir.join("../scripts/build-native.sh");
        let status = Command::new("bash")
            .arg(script)
            .status()
            .expect("failed to launch native extractor build");
        if !status.success() {
            panic!("failed to build the native Apple Vision extractor");
        }
    }

    tauri_build::build();
}
