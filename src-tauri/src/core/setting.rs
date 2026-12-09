use crate::{
    config::{Config, ISettings, SharedDraft},
    logging,
    utils::logging::Type,
};

use anyhow::Result;
use bitflags::bitflags;

pub async fn fetch_settings() -> Result<SharedDraft<ISettings>> {
    // 界面可能已经开了很久，MCP 那边刚改过盘；先对一次账再返回
    refresh_from_disk().await;
    let draft = Config::settings().await;
    let data = draft.data_arc();
    Ok(data)
}

/// 把另一个进程写进 setting.json 的改动合进内存，并尽量立刻落到系统。
///
/// 返回是否真的换过设置；调用方据此决定要不要通知界面重拉。
pub async fn refresh_from_disk() -> bool {
    // 安装任务进行中不换设置：换目录会让正在跑的安装落到错的路径上。
    // 这里在读取之前返回，磁盘戳留给下一轮轮询。
    if super::install_queue::busy() {
        return false;
    }
    let Some(fresh) = ISettings::read_if_newer().await else {
        return false;
    };
    let current = Config::settings().await.data_arc();

    let directory_changed = fresh.get_directory() != current.get_directory();
    let locale_changed = fresh.locale != current.locale;
    let size_changed = fresh.get_window_width() != current.get_window_width()
        || fresh.get_window_height() != current.get_window_height();
    let shortcut_changed = fresh.get_shortcut() != current.get_shortcut();
    let autostart_changed = fresh.get_enable_autostart() != current.get_enable_autostart();

    Config::settings().await.edit_draft(|data| *data = fresh);
    Config::settings().await.apply();
    logging!(
        info,
        Type::Setup,
        "setting.json 被其他进程改过，已热重载（目录变化: {directory_changed}）"
    );

    // 安装目录不绑在启动时刻：`dirs::` 的路径都是运行时读设置，换目录后
    // 按新路径重读已安装列表就够了，之后的安装/卸载自然跟着新目录走
    if directory_changed {
        let directory = Config::settings().await.data_arc().get_directory();
        let _ = super::node::sync_installed(directory).await;
    }
    // 托盘菜单的文案跟语言走、内容跟安装目录走
    if directory_changed || locale_changed {
        let _ = super::tray::Tray::global().update_part().await;
    }
    // 下面三项只有界面进程能做；MCP 进程里各自空转返回
    if shortcut_changed {
        let _ = crate::utils::resolve::register_shortcut().await;
    }
    if autostart_changed {
        let _ = crate::utils::resolve::sync_autostart().await;
    }
    if size_changed {
        let settings = Config::settings().await.data_arc();
        let _ = crate::utils::resolve::apply_window_size(
            settings.get_window_width(),
            settings.get_window_height(),
        );
    }

    true
}

pub async fn patch_settings(patch: &ISettings, need_save_file: bool) -> Result<()> {
    // Serialize settings changes with queue admission so a batch captures one
    // consistent directory/network configuration.
    let _admission = super::install_queue::ADMISSION.lock().await;
    if super::install_queue::busy() {
        let current = Config::settings().await.data_arc();
        let before = serde_json::to_value(&*current)?;
        let after = serde_json::to_value(patch)?;
        for key in ["directory", "mirror", "proxy", "no_proxy"] {
            if !after[key].is_null() && before[key] != after[key] {
                anyhow::bail!(
                    "Installation tasks are running; network and installation directory settings are locked"
                );
            }
        }
    }
    Config::settings().await.edit_draft(|d| {
        d.patch_settings(patch);
    });

    let update_flags = determine_update_flags(patch);
    logging!(
        debug,
        Type::Setup,
        "Determined update flags: {:?}",
        update_flags
    );
    let process_flag_result: std::result::Result<(), anyhow::Error> = {
        process_terminated_flags(update_flags, patch).await?;
        Ok(())
    };

    if let Err(err) = process_flag_result {
        Config::settings().await.discard();
        return Err(err);
    }
    Config::settings().await.apply();
    if need_save_file {
        let settings_data = Config::settings().await.data_arc();
        logging!(debug, Type::Setup, "Saving Settings data to file...");
        settings_data.save_file().await?;
    }

    // 快捷键改了立即改绑，不用重启
    if patch.shortcut.is_some() {
        crate::utils::resolve::register_shortcut().await?;
    }
    // 开机自启动改了立即同步系统注册，不用重启
    if patch.enable_autostart.is_some() {
        crate::utils::resolve::sync_autostart().await?;
    }

    Ok(())
}

// Define update flags as bitflags for better performance
bitflags! {
  #[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
  struct UpdateFlags: u16 {
        const DIRECTORY = 1 << 0;
        const LOCALE = 1 << 1;
     }
}

fn determine_update_flags(patch: &ISettings) -> UpdateFlags {
    let directory = &patch.directory;
    let locale = &patch.locale;

    let mut update_flags = UpdateFlags::empty();
    if directory.is_some() {
        update_flags.insert(UpdateFlags::DIRECTORY);
    }

    if locale.is_some() {
        update_flags.insert(UpdateFlags::LOCALE);
    }

    update_flags
}

async fn process_terminated_flags(update_flags: UpdateFlags, patch: &ISettings) -> Result<()> {
    // sync installed nodejs data when directory changes
    if update_flags.contains(UpdateFlags::DIRECTORY) {
        super::node::sync_installed(patch.directory.to_owned()).await?;
    }
    // update system tray
    if update_flags.contains(UpdateFlags::DIRECTORY | UpdateFlags::LOCALE) {
        super::tray::Tray::global().update_part().await?;
    }

    Ok(())
}
