// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // MCP clients launch the same executable with `--mcp`. Keep this check
    // before Tauri initialization: stdout must contain only MCP messages.
    if std::env::args_os().skip(1).any(|arg| arg == "--mcp") {
        if let Err(error) = nvm_desktop_lib::run_mcp() {
            eprintln!("NVM Desktop MCP server failed: {error}");
            std::process::exit(1);
        }
        return;
    }

    nvm_desktop_lib::run();
}
