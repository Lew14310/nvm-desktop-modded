//! 系统概览与天气：概览面板每 2 秒取一次 CPU / 内存 / 磁盘 / 网络 / GPU / 进程；
//! 天气走 Open-Meteo（免密钥）：先按城市名地理编码，再取当前、逐时与 5 天预报。

use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{
        Mutex, OnceLock,
        atomic::{AtomicU32, Ordering},
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use sysinfo::{Disks, Gpus, Networks, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

use super::{CmdResult, StringifyErr};

/// 两次系统采样之间的最小间隔；前端 2 秒轮询一次，重复调用直接复用上次结果
const MIN_REFRESH: Duration = Duration::from_millis(800);
/// 进程榜单只留前几名
const TOP_N: usize = 5;
/// 同一城市的天气缓存 10 分钟，避免每次打开概览都打网络
const WEATHER_TTL: Duration = Duration::from_secs(600);
/// 城市名最长字数
const MAX_CITY_CHARS: usize = 40;

#[derive(Serialize, Clone)]
pub struct DiskInfo {
    pub name: String,
    pub mount: String,
    pub total: u64,
    pub available: u64,
}

#[derive(Serialize, Clone)]
pub struct ProcInfo {
    pub pid: u32,
    pub name: String,
    /// 可执行文件路径；部分系统进程无权限读取时为 None
    pub exe: Option<String>,
    /// 占整机 CPU 的百分比（0-100），和任务管理器的算法一致
    pub cpu: f32,
    pub mem: u64,
}

#[derive(Serialize, Clone)]
pub struct BatteryHealth {
    /// 设计容量，mWh
    pub design: u32,
    /// 当前满充容量，mWh
    pub full: u32,
    /// 循环次数；固件不提供时为 None
    pub cycles: Option<u32>,
    /// 健康度百分比 = full / design * 100
    pub health: f64,
}

#[derive(Serialize, Clone)]
pub struct CoreInfo {
    /// 单核占用，0-100
    pub usage: f32,
    /// 当前频率，MHz
    pub freq: u64,
}

#[derive(Serialize, Clone)]
pub struct GpuInfo {
    pub name: String,
    /// 整卡利用率，0-100；首次采样拿不到时为 None
    pub usage: Option<f32>,
    pub mem_used: u64,
    pub mem_total: u64,
}

#[derive(Serialize, Clone)]
pub struct BatteryInfo {
    /// 电量百分比，0-100
    pub percent: u8,
    /// 正在充电
    pub charging: bool,
    /// 已接通电源
    pub plugged: bool,
    /// 预计剩余使用时间，秒；充电中或系统未知时为 None
    pub remaining: Option<u32>,
}

#[derive(Serialize, Clone)]
pub struct NetIfInfo {
    /// 适配器名，如 WLAN / 以太网
    pub name: String,
    pub ip: String,
}

#[derive(Serialize, Clone)]
pub struct SystemSnapshot {
    pub cpu: f32,
    /// CPU 型号，如 AMD Ryzen 7 5800H
    pub cpu_brand: String,
    pub cores: usize,
    pub mem_total: u64,
    pub mem_used: u64,
    pub swap_total: u64,
    pub swap_used: u64,
    /// 进程数（不含 Idle 0 号进程）
    pub process_count: usize,
    /// 系统线程总数
    pub thread_count: usize,
    /// 开机时长，秒
    pub uptime: u64,
    /// 网络实时速率，字节/秒
    pub net_rx_bps: f64,
    pub net_tx_bps: f64,
    /// 所有固定磁盘合计读写速率，字节/秒
    pub disk_read_bps: f64,
    pub disk_write_bps: f64,
    /// 带 IPv4 的主网络适配器（名称 + 本机地址）
    pub net_if: Option<NetIfInfo>,
    pub per_core: Vec<CoreInfo>,
    pub gpus: Vec<GpuInfo>,
    pub battery: Option<BatteryInfo>,
    pub disks: Vec<DiskInfo>,
    pub top_cpu: Vec<ProcInfo>,
    pub top_mem: Vec<ProcInfo>,
    /// 已建立 / 监听中的 TCP 连接数（仅 IPv4，非 Windows 为 0）
    pub tcp_established: u32,
    pub tcp_listening: u32,
    /// TCP 连接延迟（毫秒）；网络不通或尚未探测时为 None
    pub ping_ms: Option<u32>,
    /// CPU 温度（摄氏度），需要管理员授权的传感器助手
    pub cpu_temp: Option<f32>,
    /// 风扇转速（RPM），需要管理员授权的传感器助手
    pub fan_rpm: Option<u32>,
    /// 电池健康度，需要管理员授权的传感器助手
    pub battery_health: Option<BatteryHealth>,
    /// 传感器助手是否在运行且数据新鲜
    pub sensor_ready: bool,
}

/// sysinfo 的 Gpus 在 Windows 上内部持有 PDH 原始句柄（*mut c_void），编译器判定为 !Send，
/// 不能直接放进 static；这里只在 Mutex 串行访问，句柄本身与线程无关，手动声明可跨线程移动。
struct GpusBox(Gpus);

// SAFETY: 仅在 MONITOR 的 Mutex 保护下访问，同一时刻只有一个线程使用 Gpus。
unsafe impl Send for GpusBox {}

struct Monitor {
    system: System,
    disks: Disks,
    networks: Option<Networks>,
    gpus: Option<GpusBox>,
    created: Instant,
    last: Option<Instant>,
    snapshot: Option<SystemSnapshot>,
}

static MONITOR: OnceLock<Mutex<Monitor>> = OnceLock::new();

fn monitor() -> CmdResult<&'static Mutex<Monitor>> {
    if let Some(cell) = MONITOR.get() {
        return Ok(cell);
    }
    let system = System::new_all().stringify_err()?;
    // 首次采样前空等一个最小间隔，CPU 与进程占用才算得出来（否则第一帧全是 0）
    std::thread::sleep(sysinfo::MINIMUM_CPU_UPDATE_INTERVAL);
    let disks = Disks::new_with_refreshed_list().stringify_err()?;
    // 网络与 GPU 在个别环境可能枚举失败，失败时对应指标留空，不影响其他数据
    let networks = Networks::new_with_refreshed_list().ok();
    let gpus = Gpus::new_with_refreshed_list().ok().map(GpusBox);
    let _ = MONITOR.set(Mutex::new(Monitor {
        system,
        disks,
        networks,
        gpus,
        created: Instant::now(),
        last: None,
        snapshot: None,
    }));
    MONITOR
        .get()
        .ok_or_else(|| "系统监控初始化失败".to_string())
}

/// 采集一次系统快照。间隔太短时返回上一份结果，避免 CPU 差值失真。
#[tauri::command]
pub async fn system_monitor() -> CmdResult<SystemSnapshot> {
    let cell = monitor()?;
    let mut guard = cell.lock().map_err(|_| "系统监控状态不可用".to_string())?;
    if let (Some(last), Some(snapshot)) = (guard.last, guard.snapshot.as_ref()) {
        if last.elapsed() < MIN_REFRESH {
            return Ok(snapshot.clone());
        }
    }

    let monitor = &mut *guard;
    let elapsed = Instant::now()
        .saturating_duration_since(monitor.last.unwrap_or(monitor.created))
        .as_secs_f64()
        .max(0.2);

    monitor.system.refresh_memory();
    monitor.system.refresh_cpu_usage();
    // 只刷新 CPU、内存与进程路径，不读磁盘用量明细，几百个进程也只花几毫秒
    monitor.system.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing()
            .with_cpu()
            .with_memory()
            .with_exe(UpdateKind::OnlyIfNotSet),
    );
    monitor.disks.refresh(true);
    if let Some(networks) = monitor.networks.as_mut() {
        networks.refresh(true);
    }
    if let Some(gpus) = monitor.gpus.as_mut() {
        gpus.0.refresh(true);
    }

    let cores = monitor.system.cpus().len().max(1);
    let cpu_brand = monitor
        .system
        .cpus()
        .first()
        .map(|core| core.brand().trim().to_string())
        .unwrap_or_default();
    let cpu = monitor.system.global_cpu_usage().clamp(0.0, 100.0);
    let mem_total = monitor.system.total_memory();
    let mem_used = monitor.system.used_memory().min(mem_total);
    let swap_total = monitor.system.total_swap();
    let swap_used = monitor.system.used_swap().min(swap_total);
    let per_core: Vec<CoreInfo> = monitor
        .system
        .cpus()
        .iter()
        .map(|core| CoreInfo {
            usage: core.usage().clamp(0.0, 100.0),
            freq: core.frequency(),
        })
        .collect();

    // 保留单个进程：带 PID 与路径，前端可以按 PID 结束进程
    let mut processes: Vec<ProcInfo> = Vec::new();
    let mut process_count = 0usize;
    for (pid, process) in monitor.system.processes() {
        if pid.as_u32() == 0 {
            continue;
        }
        process_count += 1;
        let name = process.name().to_string_lossy().trim().to_string();
        if name.is_empty() {
            continue;
        }
        processes.push(ProcInfo {
            pid: pid.as_u32(),
            name,
            exe: process.exe().map(|path| path.to_string_lossy().to_string()),
            cpu: (process.cpu_usage() / cores as f32).clamp(0.0, 100.0),
            mem: process.memory(),
        });
    }

    let mut top_cpu = processes.clone();
    top_cpu.sort_by(|a, b| b.cpu.total_cmp(&a.cpu));
    top_cpu.truncate(TOP_N);

    let mut top_mem = processes;
    top_mem.sort_by(|a, b| b.mem.cmp(&a.mem));
    top_mem.truncate(TOP_N);

    // 网络：sysinfo 的 received/transmitted 是自上次刷新以来的增量，除以真实间隔得速率
    let mut rx = 0u64;
    let mut tx = 0u64;
    let mut net_if: Option<NetIfInfo> = None;
    if let Some(networks) = monitor.networks.as_ref() {
        for (name, data) in networks {
            let raw = name.to_string_lossy().trim().to_string();
            let lower = raw.to_lowercase();
            if lower.contains("loopback") {
                continue;
            }
            rx = rx.saturating_add(data.received());
            tx = tx.saturating_add(data.transmitted());
            // 优先拿真实物理网卡的 IPv4 展示本机地址，避免选中 VMware / vEthernet 等虚拟网卡
            if let Some(ip) = data.ip_networks().iter().find_map(|net| match net.addr {
                std::net::IpAddr::V4(v4) if !v4.is_loopback() && !v4.is_link_local() => {
                    Some(v4.to_string())
                }
                _ => None,
            }) {
                let replace = match &net_if {
                    None => true,
                    Some(existing) => {
                        is_virtual_adapter(&existing.name) && !is_virtual_adapter(&raw)
                    }
                };
                if replace {
                    net_if = Some(NetIfInfo { name: raw, ip });
                }
            }
        }
    }

    // 磁盘容量与读写速率（固定盘）
    let mut disk_read = 0u64;
    let mut disk_write = 0u64;
    let mut disks: Vec<DiskInfo> = Vec::new();
    for disk in monitor.disks.iter() {
        if disk.is_removable() || disk.total_space() == 0 {
            continue;
        }
        let usage = disk.usage();
        disk_read = disk_read.saturating_add(usage.read_bytes);
        disk_write = disk_write.saturating_add(usage.written_bytes);
        disks.push(DiskInfo {
            name: disk.name().to_string_lossy().trim().to_string(),
            mount: disk
                .mount_point()
                .to_string_lossy()
                .trim_end_matches(['\\', '/'])
                .to_string(),
            total: disk.total_space(),
            available: disk.available_space(),
        });
    }
    disks.sort_by(|a, b| a.mount.cmp(&b.mount));

    // GPU：过滤掉虚拟 / 远程适配器，最多展示 4 张
    let mut gpus: Vec<GpuInfo> = monitor
        .gpus
        .as_ref()
        .map(|list| {
            list.0
                .iter()
                .filter_map(|gpu| {
                    let name = gpu.model()?.trim().to_string();
                    if name.is_empty()
                        || name.contains("Basic Render")
                        || name.contains("Remote Display")
                    {
                        return None;
                    }
                    Some(GpuInfo {
                        name,
                        usage: gpu.usage().map(|value| value.clamp(0.0, 100.0)),
                        mem_used: gpu.used_memory().unwrap_or(0),
                        mem_total: gpu.total_memory().unwrap_or(0),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    gpus.truncate(4);

    ensure_ping();
    let sensors = read_sensors();
    let (tcp_established, tcp_listening) = tcp_counts();
    let ping = PING_MS.load(Ordering::Relaxed);

    let snapshot = SystemSnapshot {
        cpu,
        cpu_brand,
        cores,
        mem_total,
        mem_used,
        swap_total,
        swap_used,
        process_count,
        thread_count: thread_count(),
        uptime: System::uptime().unwrap_or(0),
        net_rx_bps: rx as f64 / elapsed,
        net_tx_bps: tx as f64 / elapsed,
        disk_read_bps: disk_read as f64 / elapsed,
        disk_write_bps: disk_write as f64 / elapsed,
        net_if,
        per_core,
        gpus,
        battery: battery_status(),
        disks,
        top_cpu,
        top_mem,
        tcp_established,
        tcp_listening,
        ping_ms: (ping != u32::MAX).then_some(ping),
        cpu_temp: sensors.temp,
        fan_rpm: sensors.fan,
        battery_health: sensors.battery,
        sensor_ready: sensors.ready,
    };
    monitor.last = Some(Instant::now());
    monitor.snapshot = Some(snapshot.clone());
    Ok(snapshot)
}

/// 系统线程总数；Windows 走 ToolHelp 线程快照，其他平台返回 0。
#[cfg(target_os = "windows")]
fn thread_count() -> usize {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, TH32CS_SNAPTHREAD, THREADENTRY32, Thread32First, Thread32Next,
    };

    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0) else {
            return 0;
        };
        let mut entry = THREADENTRY32 {
            dwSize: std::mem::size_of::<THREADENTRY32>() as u32,
            ..Default::default()
        };
        let mut count = 0usize;
        if Thread32First(snapshot, &mut entry).is_ok() {
            loop {
                count += 1;
                if Thread32Next(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snapshot);
        count
    }
}

#[cfg(not(target_os = "windows"))]
fn thread_count() -> usize {
    0
}

/// 常见虚拟网卡 / 隧道名；选择本机 IP 时尽量跳过
fn is_virtual_adapter(name: &str) -> bool {
    let lower = name.to_lowercase();
    [
        "vmware",
        "virtual",
        "vethernet",
        "loopback",
        "tailscale",
        "zerotier",
        "docker",
        "hyper-v",
        "bluetooth",
        "teredo",
        "isatap",
        "wintun",
        "tun",
    ]
    .iter()
    .any(|keyword| lower.contains(keyword))
}

/// 电池电量；台式机没有电池时返回 None。
#[cfg(target_os = "windows")]
fn battery_status() -> Option<BatteryInfo> {
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

    let mut status = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut status).ok()? };
    // BatteryFlag: 8=充电中, 128=无系统电池, 255=未知；BatteryLifePercent 255=未知
    if status.BatteryFlag == 255
        || status.BatteryFlag & 128 != 0
        || status.BatteryLifePercent == 255
    {
        return None;
    }
    let charging = status.BatteryFlag & 8 != 0;
    let plugged = status.ACLineStatus == 1;
    // BatteryLifeTime 为 0xFFFFFFFF 表示未知；充电或接通电源时倒计时没有意义
    let remaining = if charging || plugged || status.BatteryLifeTime == u32::MAX {
        None
    } else {
        Some(status.BatteryLifeTime)
    };
    Some(BatteryInfo {
        percent: status.BatteryLifePercent,
        charging,
        plugged,
        remaining,
    })
}

#[cfg(not(target_os = "windows"))]
fn battery_status() -> Option<BatteryInfo> {
    None
}

/// 结束指定 PID 的进程；系统进程或高权限进程可能失败。
#[tauri::command]
pub async fn kill_process(pid: u32) -> CmdResult<()> {
    if pid == 0 || pid == std::process::id() {
        return Err("不能结束该进程".into());
    }
    let cell = monitor()?;
    let guard = cell.lock().map_err(|_| "系统监控状态不可用".to_string())?;
    let process = guard
        .system
        .process(sysinfo::Pid::from_u32(pid))
        .ok_or_else(|| "进程不存在或已退出".to_string())?;
    if process.kill() {
        Ok(())
    } else {
        Err("结束进程失败，可能需要管理员权限".into())
    }
}

/// TCP 已建立 / 监听连接数；Windows 走 GetExtendedTcpTable，其他平台返回 0。
#[cfg(target_os = "windows")]
fn tcp_counts() -> (u32, u32) {
    use windows::Win32::NetworkManagement::IpHelper::{
        GetExtendedTcpTable, MIB_TCP_STATE_ESTAB, MIB_TCP_STATE_LISTEN, MIB_TCPROW_OWNER_PID,
        MIB_TCPTABLE_OWNER_PID, TCP_TABLE_OWNER_PID_ALL,
    };
    use windows::Win32::Networking::WinSock::AF_INET;

    let mut size = 0u32;
    unsafe {
        let _ = GetExtendedTcpTable(
            None,
            &mut size,
            false,
            AF_INET.0 as u32,
            TCP_TABLE_OWNER_PID_ALL,
            0,
        );
    }
    if size == 0 {
        return (0, 0);
    }
    let mut buf = vec![0u8; size as usize];
    let ret = unsafe {
        GetExtendedTcpTable(
            Some(buf.as_mut_ptr() as *mut core::ffi::c_void),
            &mut size,
            false,
            AF_INET.0 as u32,
            TCP_TABLE_OWNER_PID_ALL,
            0,
        )
    };
    if ret != 0 {
        return (0, 0);
    }
    let mut established = 0u32;
    let mut listening = 0u32;
    unsafe {
        let table = buf.as_ptr() as *const MIB_TCPTABLE_OWNER_PID;
        let count = (*table).dwNumEntries as usize;
        let rows = std::ptr::addr_of!((*table).table) as *const MIB_TCPROW_OWNER_PID;
        for index in 0..count {
            let state = (*rows.add(index)).dwState;
            if state == MIB_TCP_STATE_ESTAB.0 as u32 {
                established += 1;
            } else if state == MIB_TCP_STATE_LISTEN.0 as u32 {
                listening += 1;
            }
        }
    }
    (established, listening)
}

#[cfg(not(target_os = "windows"))]
fn tcp_counts() -> (u32, u32) {
    (0, 0)
}

/// 网络延迟缓存：u32::MAX 表示尚未测出 / 不可达
static PING_MS: AtomicU32 = AtomicU32::new(u32::MAX);
static PING_STARTED: OnceLock<()> = OnceLock::new();

/// 后台线程每 10 秒测一次到公共 DNS 的 TCP 握手耗时，不阻塞快照采样
fn ensure_ping() {
    PING_STARTED.get_or_init(|| {
        let _ = std::thread::Builder::new()
            .name("nvmd-ping".into())
            .spawn(|| {
                loop {
                    let value = measure_ping().unwrap_or(u32::MAX);
                    PING_MS.store(value, Ordering::Relaxed);
                    std::thread::sleep(Duration::from_secs(10));
                }
            });
    });
}

fn measure_ping() -> Option<u32> {
    let targets = ["223.5.5.5:443", "114.114.114.114:53"];
    for target in targets {
        let Ok(addr) = target.parse::<std::net::SocketAddr>() else {
            continue;
        };
        let started = Instant::now();
        if std::net::TcpStream::connect_timeout(&addr, Duration::from_millis(900)).is_ok() {
            return Some(started.elapsed().as_millis().min(u32::MAX as u128) as u32);
        }
    }
    None
}

/// 传感器助手写出的临时文件（管理员权限的 PowerShell 每 3 秒更新一次）
#[derive(Deserialize, Default)]
struct SensorFile {
    temp: Option<f64>,
    fan: Option<u32>,
    design: Option<u32>,
    full: Option<u32>,
    cycles: Option<u32>,
}

struct SensorRead {
    ready: bool,
    temp: Option<f32>,
    fan: Option<u32>,
    battery: Option<BatteryHealth>,
}

impl SensorRead {
    fn empty(ready: bool) -> Self {
        Self {
            ready,
            temp: None,
            fan: None,
            battery: None,
        }
    }
}

fn sensor_file_path() -> PathBuf {
    std::env::temp_dir().join(format!("nvmd-sensors-{}.json", std::process::id()))
}

/// 文件 15 秒内更新过即认为传感器助手仍在运行
fn sensor_file_fresh() -> bool {
    std::fs::metadata(sensor_file_path())
        .ok()
        .and_then(|meta| meta.modified().ok())
        .and_then(|time| time.elapsed().ok())
        .map(|elapsed| elapsed < Duration::from_secs(15))
        .unwrap_or(false)
}

fn read_sensors() -> SensorRead {
    if !sensor_file_fresh() {
        return SensorRead::empty(false);
    }
    let Ok(raw) = std::fs::read_to_string(sensor_file_path()) else {
        return SensorRead::empty(false);
    };
    let Ok(file) = serde_json::from_str::<SensorFile>(&raw) else {
        return SensorRead::empty(false);
    };
    let battery = match (file.design, file.full) {
        (Some(design), Some(full)) if design > 0 && full > 0 => Some(BatteryHealth {
            design,
            full,
            cycles: file.cycles,
            health: ((full as f64 / design as f64) * 100.0).clamp(0.0, 150.0),
        }),
        _ => None,
    };
    SensorRead {
        ready: true,
        temp: file
            .temp
            .filter(|value| *value > 0.0 && *value < 150.0)
            .map(|value| value as f32),
        fan: file.fan.filter(|value| *value > 0),
        battery,
    }
}

/// 请求管理员权限并启动传感器助手；已经在跑时直接返回成功。
#[tauri::command]
pub async fn request_sensor_access() -> CmdResult<()> {
    tauri::async_runtime::spawn_blocking(request_sensor_access_sync)
        .await
        .map_err(|e| format!("申请权限失败：{e}"))?
}

#[cfg(target_os = "windows")]
const SENSOR_SCRIPT: &str = r#"$ErrorActionPreference = 'SilentlyContinue'
$out = '__OUT__'
$parent = __PID__
function Read-NvmdSensors {
  $temp = $null; $fan = $null; $design = $null; $full = $null; $cycles = $null
  try {
    $zones = Get-CimInstance -Namespace root/WMI -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop
    $vals = @()
    foreach ($z in $zones) {
      $c = [math]::Round(($z.CurrentTemperature / 10.0) - 273.15, 1)
      if ($c -gt 0 -and $c -lt 150) { $vals += $c }
    }
    if ($vals.Count -gt 0) { $temp = ($vals | Measure-Object -Maximum).Maximum }
  } catch {}
  try {
    $fans = Get-CimInstance -Namespace root/cimv2 -ClassName Win32_Fan -ErrorAction Stop
    foreach ($f in $fans) {
      if ($f.DesiredSpeed -and $f.DesiredSpeed -gt 0) { $fan = [int]$f.DesiredSpeed; break }
    }
  } catch {}
  try {
    $sd = Get-CimInstance -Namespace root/WMI -ClassName BatteryStaticData -ErrorAction Stop | Select-Object -First 1
    $fc = Get-CimInstance -Namespace root/WMI -ClassName BatteryFullChargedCapacity -ErrorAction Stop | Select-Object -First 1
    $cc = Get-CimInstance -Namespace root/WMI -ClassName BatteryCycleCount -ErrorAction Stop | Select-Object -First 1
    if ($sd -and $sd.DesignedCapacity -gt 0) { $design = [int]$sd.DesignedCapacity }
    if ($fc -and $fc.FullChargedCapacity -gt 0) { $full = [int]$fc.FullChargedCapacity }
    if ($cc -and $null -ne $cc.CycleCount) { $cycles = [int]$cc.CycleCount }
  } catch {}
  $json = ([ordered]@{ temp = $temp; fan = $fan; design = $design; full = $full; cycles = $cycles; at = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() } | ConvertTo-Json -Compress)
  [System.IO.File]::WriteAllText($out, $json, (New-Object System.Text.UTF8Encoding($false)))
}
while (Get-Process -Id $parent -ErrorAction SilentlyContinue) {
  Read-NvmdSensors
  Start-Sleep -Seconds 3
}
"#;

#[cfg(target_os = "windows")]
fn request_sensor_access_sync() -> CmdResult<()> {
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    if sensor_file_fresh() {
        return Ok(());
    }
    let out = sensor_file_path();
    let script = std::env::temp_dir().join(format!("nvmd-sensors-{}.ps1", std::process::id()));
    let body = SENSOR_SCRIPT
        .replace("__OUT__", &out.to_string_lossy().replace('\'', "''"))
        .replace("__PID__", &std::process::id().to_string());
    std::fs::write(&script, body).map_err(|e| format!("写入传感器脚本失败：{e}"))?;

    // 通过 Start-Process -Verb RunAs 弹 UAC；用户取消时 PowerShell 以非 0 退出
    let args = format!(
        "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"{}\"",
        script.display()
    );
    let command = format!(
        "try {{ Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -ArgumentList '{}' -ErrorAction Stop }} catch {{ exit 1 }}",
        args.replace('\'', "''")
    );
    let status = std::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &command,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("申请权限失败：{e}"))?;
    if !status.success() {
        return Err("未获得管理员权限".into());
    }
    for _ in 0..60 {
        if sensor_file_fresh() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    Err("未读取到传感器数据".into())
}

#[cfg(not(target_os = "windows"))]
fn request_sensor_access_sync() -> CmdResult<()> {
    Err("当前平台不支持传感器读取".into())
}

#[derive(Serialize, Clone)]
pub struct AirData {
    /// 美国 AQI 指数；接口未返回时为 None
    pub aqi: Option<u16>,
    pub pm2_5: Option<f64>,
    pub pm10: Option<f64>,
    pub ozone: Option<f64>,
    pub no2: Option<f64>,
    pub so2: Option<f64>,
    pub co: Option<f64>,
}

#[derive(Serialize, Clone)]
pub struct WeatherCurrent {
    pub temp: f64,
    pub feels: f64,
    pub humidity: f64,
    pub wind: f64,
    pub code: u16,
    pub is_day: bool,
}

#[derive(Serialize, Clone)]
pub struct WeatherHour {
    /// 本地时间，形如 2026-12-28T10:00
    pub time: String,
    pub temp: f64,
    pub code: u16,
    pub is_day: bool,
}

#[derive(Serialize, Clone)]
pub struct WeatherDay {
    /// 本地日期，形如 2026-12-28
    pub date: String,
    pub code: u16,
    pub min: f64,
    pub max: f64,
}

#[derive(Serialize, Clone)]
pub struct WeatherData {
    pub city: String,
    /// 省份 / 一级行政区（来自地理编码的 admin1），用于日历底部概览
    pub province: String,
    pub updated: u64,
    pub current: WeatherCurrent,
    pub hourly: Vec<WeatherHour>,
    pub daily: Vec<WeatherDay>,
    /// 空气质量（Open-Meteo Air Quality，免密钥）；失败时为 None，不影响天气展示
    pub air: Option<AirData>,
}

static WEATHER_CACHE: OnceLock<Mutex<HashMap<String, (Instant, WeatherData)>>> = OnceLock::new();

fn weather_cache() -> &'static Mutex<HashMap<String, (Instant, WeatherData)>> {
    WEATHER_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn f64_field(value: &serde_json::Value, key: &str) -> CmdResult<f64> {
    value
        .get(key)
        .and_then(|v| v.as_f64())
        .ok_or_else(|| "天气数据格式异常".to_string())
}

fn arr<'a>(value: &'a serde_json::Value, key: &str) -> &'a [serde_json::Value] {
    value
        .get(key)
        .and_then(|v| v.as_array())
        .map(|v| v.as_slice())
        .unwrap_or(&[])
}

fn num_at(list: &[serde_json::Value], index: usize) -> f64 {
    list.get(index).and_then(|v| v.as_f64()).unwrap_or(0.0)
}

fn int_at(list: &[serde_json::Value], index: usize) -> u16 {
    list.get(index).and_then(|v| v.as_i64()).unwrap_or(0) as u16
}

/// 按城市名取当前天气、未来 13 小时逐时与 5 天预报；同一城市缓存 10 分钟。
#[tauri::command]
pub async fn weather_snapshot(city: String) -> CmdResult<WeatherData> {
    let city: String = city.trim().chars().take(MAX_CITY_CHARS).collect();
    if city.is_empty() {
        return Err("请先填写城市".into());
    }
    if let Ok(cache) = weather_cache().lock() {
        if let Some((at, hit)) = cache.get(&city) {
            if at.elapsed() < WEATHER_TTL {
                return Ok(hit.clone());
            }
        }
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|e| format!("天气请求初始化失败：{e}"))?;

    let geo: serde_json::Value = client
        .get("https://geocoding-api.open-meteo.com/v1/search")
        .query(&[
            ("name", city.as_str()),
            ("count", "1"),
            ("language", "zh"),
            ("format", "json"),
        ])
        .send()
        .await
        .and_then(|res| res.error_for_status())
        .map_err(|e| format!("城市查询失败：{e}"))?
        .json()
        .await
        .map_err(|e| format!("城市查询失败：{e}"))?;

    let hit = geo
        .get("results")
        .and_then(|v| v.as_array())
        .and_then(|list| list.first())
        .ok_or_else(|| format!("没有找到城市「{city}」"))?;
    let lat = f64_field(hit, "latitude")?;
    let lon = f64_field(hit, "longitude")?;
    let place = hit
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or(&city)
        .to_string();
    let province = hit
        .get("admin1")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let url = format!(
        "https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}\
         &current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day\
         &hourly=temperature_2m,weather_code,is_day\
         &daily=weather_code,temperature_2m_max,temperature_2m_min\
         &timezone=auto&forecast_days=5"
    );
    let cast: serde_json::Value = client
        .get(url)
        .send()
        .await
        .and_then(|res| res.error_for_status())
        .map_err(|e| format!("天气获取失败：{e}"))?
        .json()
        .await
        .map_err(|e| format!("天气获取失败：{e}"))?;

    let current_raw = cast
        .get("current")
        .ok_or_else(|| "天气数据格式异常".to_string())?;
    let current = WeatherCurrent {
        temp: f64_field(current_raw, "temperature_2m")?,
        feels: f64_field(current_raw, "apparent_temperature")?,
        humidity: f64_field(current_raw, "relative_humidity_2m")?,
        wind: f64_field(current_raw, "wind_speed_10m")?,
        code: f64_field(current_raw, "weather_code")? as u16,
        is_day: current_raw
            .get("is_day")
            .and_then(|v| v.as_i64())
            .unwrap_or(1)
            != 0,
    };

    let hourly_raw = cast
        .get("hourly")
        .ok_or_else(|| "天气数据格式异常".to_string())?;
    let times = arr(hourly_raw, "time");
    let h_temp = arr(hourly_raw, "temperature_2m");
    let h_code = arr(hourly_raw, "weather_code");
    let h_day = arr(hourly_raw, "is_day");
    let current_time = current_raw
        .get("time")
        .and_then(|v| v.as_str())
        .unwrap_or_default();
    let start = times
        .iter()
        .position(|t| t.as_str().map(|s| s >= current_time).unwrap_or(false))
        .unwrap_or(0);
    let hourly: Vec<WeatherHour> = (start..times.len().min(start + 13))
        .map(|i| WeatherHour {
            time: times[i].as_str().unwrap_or_default().to_string(),
            temp: num_at(h_temp, i),
            code: int_at(h_code, i),
            is_day: h_day.get(i).and_then(|v| v.as_i64()).unwrap_or(1) != 0,
        })
        .collect();

    let daily_raw = cast
        .get("daily")
        .ok_or_else(|| "天气数据格式异常".to_string())?;
    let dates = arr(daily_raw, "time");
    let d_code = arr(daily_raw, "weather_code");
    let d_max = arr(daily_raw, "temperature_2m_max");
    let d_min = arr(daily_raw, "temperature_2m_min");
    let daily: Vec<WeatherDay> = (0..dates.len().min(5))
        .map(|i| WeatherDay {
            date: dates[i].as_str().unwrap_or_default().to_string(),
            code: int_at(d_code, i),
            min: num_at(d_min, i),
            max: num_at(d_max, i),
        })
        .collect();

    let air = fetch_air(&client, lat, lon).await;

    let updated = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let data = WeatherData {
        city: place,
        province,
        updated,
        current,
        hourly,
        daily,
        air,
    };
    if let Ok(mut cache) = weather_cache().lock() {
        cache.insert(city, (Instant::now(), data.clone()));
    }
    Ok(data)
}

/// 按经纬度取当前空气质量；任何失败都静默返回 None
async fn fetch_air(client: &reqwest::Client, lat: f64, lon: f64) -> Option<AirData> {
    let url = format!(
        "https://air-quality-api.open-meteo.com/v1/air-quality?latitude={lat}&longitude={lon}\
         &current=us_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone\
         &timezone=auto"
    );
    let payload: serde_json::Value = client
        .get(url)
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .json()
        .await
        .ok()?;
    let current = payload.get("current")?;
    let number = |key: &str| current.get(key).and_then(|value| value.as_f64());
    Some(AirData {
        aqi: number("us_aqi").map(|value| value.round().clamp(0.0, 500.0) as u16),
        pm2_5: number("pm2_5"),
        pm10: number("pm10"),
        ozone: number("ozone"),
        no2: number("nitrogen_dioxide"),
        so2: number("sulphur_dioxide"),
        co: number("carbon_monoxide"),
    })
}
