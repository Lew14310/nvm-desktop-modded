use crate::{
    logging,
    utils::{dirs, help, logging::Type},
};

use anyhow::Result;
use get_node::Proxy;
use serde::{Deserialize, Serialize};

#[derive(Default, Debug, Clone, Deserialize, Serialize)]
pub struct ISettings {
    /// whether to exit the program or minimize when clicking the close button
    /// value: `minimize` or `close`
    pub closer: Option<String>,

    /// open the project file using the code editor
    /// designed by default for VSCode's 'code' command
    #[serde(default = "default_coder")]
    pub coder: Option<String>,

    /// installation directory
    pub directory: Option<String>,

    /// not show the window on launch
    pub enable_silent_start: Option<bool>,

    /// launch the app at system startup (default: on)
    pub enable_autostart: Option<bool>,

    /// language
    /// `en` or `zh-CN`
    pub locale: Option<String>,

    /// node download url
    pub mirror: Option<String>,

    /// JDK catalog API base url
    pub jdk_api: Option<String>,

    /// GitHub API base url (used to list remote repositories)
    pub github_api: Option<String>,

    /// Gitee API base url
    pub gitee_api: Option<String>,

    /// GitLab API base url. Kept at the default so self-hosted instances can
    /// derive `https://<host>/api/v4` from the account host.
    pub gitlab_api: Option<String>,

    /// optional origin prefix applied to `git clone` urls
    pub clone_prefix: Option<String>,

    /// proxy ip & ip
    pub proxy: Option<Proxy>,

    /// disable proxy
    /// valid with system proxy mode
    /// invalid with `TUN` proxy mode
    pub no_proxy: Option<bool>,

    /// app theme
    /// `system` or `light` or `dark`
    pub theme: Option<String>,

    /// node version config file name
    /// default: `.nvmdrc`
    pub node_version_file: Option<String>,

    /// embed server port
    /// default: 53333
    #[serde(default = "default_embed_server_port")]
    pub embed_server_port: Option<u16>,

    /// runtime navigation position
    /// `top`, `bottom`, `left` or `right`
    pub nav_position: Option<String>,

    /// tray panel width in logical pixels
    pub window_width: Option<f64>,

    /// tray panel height in logical pixels
    pub window_height: Option<f64>,

    /// global shortcut that pops the panel near the middle of the screen.
    /// Empty string disables it. Accelerator format, e.g. `Alt+Space`.
    pub shortcut: Option<String>,
}

#[cfg(windows)]
fn default_coder() -> Option<String> {
    Some("code.cmd".to_string())
}

#[cfg(unix)]
fn default_coder() -> Option<String> {
    Some("code".to_string())
}

fn default_embed_server_port() -> Option<u16> {
    Some(53333)
}

/// Default download / API endpoints. Kept as `pub const` so every core module
/// shares one source of truth when a user has not configured an override.
pub const DEFAULT_NODE_MIRROR: &str = "https://nodejs.org/dist";
pub const DEFAULT_JDK_API: &str = "https://api.foojay.io/disco/v3.0";
pub const DEFAULT_GITHUB_API: &str = "https://api.github.com";
pub const DEFAULT_GITEE_API: &str = "https://gitee.com/api/v5";
pub const DEFAULT_GITLAB_API: &str = "https://gitlab.com/api/v4";
pub const DEFAULT_CLONE_PREFIX: &str = "";
pub const DEFAULT_WINDOW_WIDTH: f64 = 800.0;
pub const DEFAULT_WINDOW_HEIGHT: f64 = 600.0;

/// 唤起面板的默认全局快捷键（Alt+Space 在各平台都不太冲突）
pub const DEFAULT_SHORTCUT: &str = "Alt+Space";

impl ISettings {
    pub async fn new() -> Self {
        match dirs::settings_path() {
            Ok(path) => match help::read_json(&path).await {
                Ok(settings) => settings,
                Err(err) => {
                    logging!(error, Type::Config, "{err}");
                    Self::template()
                }
            },
            Err(err) => {
                logging!(error, Type::Config, "{err}");
                Self::template()
            }
        }
    }

    /// return the default settings config
    pub fn template() -> Self {
        Self {
            closer: Some("minimize".into()),
            coder: default_coder(),
            directory: Some(dirs::default_install_dir().to_string_lossy().to_string()),
            enable_silent_start: Some(false),
            enable_autostart: Some(true),
            locale: Some("zh-CN".into()),
            proxy: None,
            mirror: Some(DEFAULT_NODE_MIRROR.into()),
            jdk_api: Some(DEFAULT_JDK_API.into()),
            github_api: Some(DEFAULT_GITHUB_API.into()),
            gitee_api: Some(DEFAULT_GITEE_API.into()),
            gitlab_api: Some(DEFAULT_GITLAB_API.into()),
            clone_prefix: Some(DEFAULT_CLONE_PREFIX.into()),
            no_proxy: Some(false),
            theme: Some("system".into()),
            node_version_file: Some(".nvmdrc".into()),
            nav_position: Some("left".into()),
            window_width: Some(DEFAULT_WINDOW_WIDTH),
            window_height: Some(DEFAULT_WINDOW_HEIGHT),
            shortcut: Some(DEFAULT_SHORTCUT.into()),
            ..Self::default()
        }
    }

    /// Effective values, falling back to the built-in defaults when a field is
    /// missing (e.g. an older settings.json written before these existed).
    pub fn get_mirror(&self) -> String {
        self.mirror
            .clone()
            .unwrap_or_else(|| DEFAULT_NODE_MIRROR.into())
    }
    pub fn get_jdk_api(&self) -> String {
        self.jdk_api
            .clone()
            .unwrap_or_else(|| DEFAULT_JDK_API.into())
    }
    pub fn get_github_api(&self) -> String {
        self.github_api
            .clone()
            .unwrap_or_else(|| DEFAULT_GITHUB_API.into())
    }
    pub fn get_gitee_api(&self) -> String {
        self.gitee_api
            .clone()
            .unwrap_or_else(|| DEFAULT_GITEE_API.into())
    }
    pub fn get_gitlab_api(&self) -> String {
        self.gitlab_api
            .clone()
            .unwrap_or_else(|| DEFAULT_GITLAB_API.into())
    }
    pub fn get_clone_prefix(&self) -> String {
        self.clone_prefix
            .clone()
            .unwrap_or_else(|| DEFAULT_CLONE_PREFIX.into())
    }

    pub fn into_response(&self) -> ISettingsResponse {
        self.clone().into()
    }

    pub async fn save_file(&self) -> Result<()> {
        help::save_json(&dirs::settings_path()?, self, None).await
    }

    /// 开机自启动；老配置缺字段时默认开启
    pub fn get_enable_autostart(&self) -> bool {
        self.enable_autostart.unwrap_or(true)
    }

    /// get the value of `closer`
    pub fn get_closer(&self) -> Option<String> {
        self.closer.clone()
    }

    /// get the value of `node_version_file`
    pub fn get_node_version_file(&self) -> String {
        self.node_version_file.clone().unwrap_or(".nvmdrc".into())
    }

    /// get the value of `directory`
    pub fn get_directory(&self) -> Option<String> {
        self.directory.clone()
    }

    /// get the effective runtime navigation position
    pub fn get_nav_position(&self) -> String {
        self.nav_position.clone().unwrap_or_else(|| "left".into())
    }

    pub fn get_window_width(&self) -> f64 {
        self.window_width.unwrap_or(DEFAULT_WINDOW_WIDTH)
    }

    pub fn get_window_height(&self) -> f64 {
        self.window_height.unwrap_or(DEFAULT_WINDOW_HEIGHT)
    }

    /// 全局快捷键；空串表示不注册
    pub fn get_shortcut(&self) -> String {
        self.shortcut
            .clone()
            .unwrap_or_else(|| DEFAULT_SHORTCUT.into())
    }

    /// update settings config
    pub fn patch_settings(&mut self, patch: &Self) {
        macro_rules! patch {
            ($key: tt) => {
                if patch.$key.is_some() {
                    self.$key = patch.$key.clone();
                }
            };
        }

        patch!(closer);
        patch!(coder);
        patch!(directory);
        patch!(enable_silent_start);
        patch!(enable_autostart);
        patch!(locale);
        patch!(mirror);
        patch!(jdk_api);
        patch!(github_api);
        patch!(gitee_api);
        patch!(gitlab_api);
        patch!(clone_prefix);
        patch!(node_version_file);
        patch!(proxy);
        patch!(no_proxy);
        patch!(theme);
        patch!(embed_server_port);
        patch!(nav_position);
        patch!(window_width);
        patch!(window_height);
        patch!(shortcut);
    }
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ISettingsResponse {
    pub closer: Option<String>,
    pub coder: Option<String>,
    pub directory: Option<String>,
    pub enable_silent_start: Option<bool>,
    pub enable_autostart: Option<bool>,
    pub locale: Option<String>,
    pub mirror: Option<String>,
    pub jdk_api: Option<String>,
    pub github_api: Option<String>,
    pub gitee_api: Option<String>,
    pub gitlab_api: Option<String>,
    pub clone_prefix: Option<String>,
    pub proxy: Option<Proxy>,
    pub no_proxy: Option<bool>,
    pub theme: Option<String>,
    pub node_version_file: Option<String>,
    pub embed_server_port: Option<u16>,
    pub nav_position: Option<String>,
    pub window_width: Option<f64>,
    pub window_height: Option<f64>,
    pub shortcut: Option<String>,
}

impl From<ISettings> for ISettingsResponse {
    fn from(settings: ISettings) -> Self {
        Self {
            closer: settings.closer,
            coder: settings.coder,
            directory: settings.directory,
            enable_silent_start: settings.enable_silent_start,
            enable_autostart: settings.enable_autostart,
            locale: settings.locale,
            mirror: settings.mirror,
            jdk_api: settings.jdk_api,
            github_api: settings.github_api,
            gitee_api: settings.gitee_api,
            gitlab_api: settings.gitlab_api,
            clone_prefix: settings.clone_prefix,
            proxy: settings.proxy,
            no_proxy: settings.no_proxy,
            theme: settings.theme,
            node_version_file: settings.node_version_file,
            embed_server_port: settings.embed_server_port,
            nav_position: settings.nav_position,
            window_width: settings.window_width,
            window_height: settings.window_height,
            shortcut: settings.shortcut,
        }
    }
}
