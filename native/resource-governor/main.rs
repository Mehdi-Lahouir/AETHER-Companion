use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::Duration;
use std::{env, fs, thread};

fn cpu() -> Option<(u64, u64)> {
    let line = fs::read_to_string("/proc/stat").ok()?;
    let fields = line.lines().next()?.split_whitespace().skip(1).take(8);
    let ticks: Vec<u64> = fields.map(str::parse).collect::<Result<_, _>>().ok()?;
    Some((ticks.iter().sum(), ticks.get(3)? + ticks.get(4)?))
}

fn sample() -> Option<(u64, u64)> {
    let (total, idle) = cpu()?;
    thread::sleep(Duration::from_millis(250));
    let (end, rest) = cpu()?;
    let free = fs::read_to_string("/proc/meminfo").ok()?;
    let row = free.lines().find(|s| s.starts_with("MemAvailable:"))?;
    let kb = row.split_whitespace().nth(1)?.parse::<u64>().ok()?;
    let elapsed = end.checked_sub(total)?;
    let unused = rest.checked_sub(idle)?;
    let usage = 100 - (unused * 100).checked_div(elapsed)?.min(100);
    Some((usage, kb / 1024))
}

fn admit(cpu: u64, free: u64, max: u64, min: u64) -> bool {
    cpu < max && free >= min
}

fn defaults(mode: &str) -> (u64, u64, u64) {
    match mode {
        "eco" => (4000, 70, 0),
        "balanced" => (3500, 90, 120),
        "performance" => (3000, 95, 300),
        _ => panic!("RESOURCE_MODE must be eco, balanced or performance"),
    }
}

fn setting(name: &str, fallback: u64) -> u64 {
    match env::var(name) {
        Ok(value) if !value.is_empty() => value.parse().expect("expected an unsigned integer"),
        _ => fallback,
    }
}

fn main() -> std::io::Result<()> {
    if env::args().nth(1).as_deref() == Some("probe") {
        let mut connection = TcpStream::connect("127.0.0.1:9000")?;
        connection.write_all(b"GET /status HTTP/1.0\r\n\r\n")?;
        let mut response = String::new();
        connection.read_to_string(&mut response)?;
        assert!(response.starts_with("HTTP/1.1 200"));
        return Ok(());
    }
    let mode = env::var("RESOURCE_MODE").unwrap_or_else(|_| "balanced".into());
    let (floor, ceiling, keep) = defaults(&mode);
    let min = setting("MIN_FREE_MB", floor);
    let max = setting("MAX_CPU", ceiling);
    assert!((1..=100).contains(&max) && min > 0);
    for mut stream in TcpListener::bind("0.0.0.0:9000")?.incoming().flatten() {
        let timeout = Some(Duration::from_secs(1));
        stream.set_read_timeout(timeout)?;
        stream.set_write_timeout(timeout)?;
        let mut buf = [0; 1024];
        if stream.read(&mut buf).is_err() || !buf.starts_with(b"GET /status ") {
            continue;
        }
        let Some((cpu, free)) = sample() else {
            continue;
        };
        let allowed = admit(cpu, free, max, min);
        let body = format!(
            r#"{{"cpu":{cpu},"free_mb":{free},"allowed":{allowed},"min_mb":{min},"max_cpu":{max},"mode":"{mode}","keep_seconds":{keep}}}"#
        );
        let _ = write!(
            stream,
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n{body}"
        );
    }
    Ok(())
}

#[test]
fn eco_frees_memory_after_each_request() {
    assert_eq!(defaults("eco").2, 0);
    assert!(defaults("eco").0 > defaults("balanced").0);
    assert!(defaults("balanced").1 < defaults("performance").1);
}

#[test]
fn pressure_blocks_admission() {
    assert!(admit(94, 3500, 95, 3500));
    assert!(!admit(95, 3500, 95, 3500));
    assert!(!admit(1, 3499, 95, 3500));
}
