pub type CmdResult<T = ()> = Result<T, String>;

// Command modules
pub mod app;
pub mod bookmark;
pub mod browser_home;
pub mod clipboard;
pub mod configuration;
pub mod data_dir;
pub mod git;
pub mod group;
pub mod jdk;
pub mod launcher;
pub mod launcher_icon;
pub mod llm;
pub mod memo;
pub mod monitor;
pub mod netlog;
pub mod node;
pub mod novel;
pub mod pnpm;
pub mod project;
pub mod pty;
pub mod pty_web;
pub mod selection_popup;
pub mod setting;
pub mod tools;
pub mod translation;
pub mod web_ide;

pub trait StringifyErr<T> {
    fn stringify_err(self) -> CmdResult<T>;
    fn stringify_err_log<F>(self, log_fn: F) -> CmdResult<T>
    where
        F: Fn(&str);
}

impl<T, E: std::fmt::Display> StringifyErr<T> for Result<T, E> {
    fn stringify_err(self) -> CmdResult<T> {
        self.map_err(|e| e.to_string().into())
    }

    fn stringify_err_log<F>(self, log_fn: F) -> CmdResult<T>
    where
        F: Fn(&str),
    {
        self.map_err(|e| {
            let msg = String::from(e.to_string());
            log_fn(&msg);
            msg
        })
    }
}
