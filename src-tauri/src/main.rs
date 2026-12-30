#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Some(exit_code) = edifier_studio_lib::try_handle_cli_helper() {
        std::process::exit(exit_code);
    }
    edifier_studio_lib::run()
}
