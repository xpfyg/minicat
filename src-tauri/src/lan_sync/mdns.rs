use crate::lan_sync::protocol::MDNS_SERVICE_TYPE;
use if_addrs::{IfAddr, IfOperStatus};
use mdns_sd::{ServiceDaemon, ServiceInfo};
use std::collections::HashSet;
use std::net::Ipv4Addr;
use std::time::Duration;

fn rfc1918_rank(ip: Ipv4Addr) -> u8 {
    let o = ip.octets();
    if o[0] == 192 && o[1] == 168 {
        0
    } else if o[0] == 10 {
        1
    } else if o[0] == 172 && (16..=31).contains(&o[1]) {
        2
    } else {
        3
    }
}

pub fn enumerate_lan_ipv4s() -> Vec<Ipv4Addr> {
    let Ok(ifaces) = if_addrs::get_if_addrs() else {
        return Vec::new();
    };
    let mut seen = HashSet::new();
    let mut ips = Vec::new();
    for iface in ifaces {
        if iface.oper_status != IfOperStatus::Up
            || iface.is_loopback()
            || iface.is_link_local()
        {
            continue;
        }
        if let IfAddr::V4(v4) = iface.addr {
            let ip = v4.ip;
            if ip.is_unspecified()
                || ip.is_multicast()
                || ip.is_broadcast()
                || ip.is_loopback()
                || ip.is_link_local()
            {
                continue;
            }
            if seen.insert(ip) {
                ips.push(ip);
            }
        }
    }
    ips.sort_by_key(|ip| (rfc1918_rank(*ip), ip.octets()));
    ips
}

fn truncate_utf8_bytes(s: &str, max_bytes: usize) -> String {
    let mut out = String::new();
    for ch in s.trim().chars() {
        if out.len() + ch.len_utf8() > max_bytes {
            break;
        }
        out.push(ch);
    }
    out
}

fn sanitize_instance_name(device_name: &str) -> String {
    let cleaned: String = device_name
        .trim()
        .chars()
        .filter(|&c| !c.is_control())
        .map(|c| if c == '.' || c == '\\' { ' ' } else { c })
        .collect();
    let truncated = truncate_utf8_bytes(&cleaned, 60);
    if truncated.is_empty() {
        "MiniCat".to_string()
    } else {
        truncated
    }
}

pub struct MdnsHandle {
    daemon: Option<ServiceDaemon>,
    registered_fullname: String,
}

impl MdnsHandle {
    pub fn start(
        pc_device_id: &str,
        device_name: &str,
        fp: &str,
        port: u16,
    ) -> Result<Self, String> {
        let daemon = ServiceDaemon::new().map_err(|e| format!("mDNS daemon init failed: {}", e))?;
        let ty_domain = format!("{}.local.", MDNS_SERVICE_TYPE);
        let instance_name = sanitize_instance_name(device_name);

        let fp_clean: String = fp
            .chars()
            .filter(|c| c.is_ascii_alphanumeric())
            .take(8)
            .collect::<String>()
            .to_ascii_lowercase();
        let host_label = if fp_clean.is_empty() {
            "minicat-pc".to_string()
        } else {
            format!("minicat-{}", fp_clean)
        };
        let host_name = format!("{}.local.", host_label);

        let ips_str = enumerate_lan_ipv4s()
            .into_iter()
            .map(|ip| ip.to_string())
            .collect::<Vec<_>>()
            .join(",");

        let txt_name = truncate_utf8_bytes(device_name, 190);
        let txt_name_ref = if txt_name.is_empty() {
            "MiniCat"
        } else {
            txt_name.as_str()
        };
        let props = [
            ("v", "1"),
            ("id", pc_device_id),
            ("name", txt_name_ref),
            ("fp", fp),
        ];

        let info = ServiceInfo::new(
            &ty_domain,
            &instance_name,
            &host_name,
            ips_str.as_str(),
            port,
            &props[..],
        )
        .map_err(|e| format!("mDNS ServiceInfo failed: {}", e))?
        .enable_addr_auto();

        let registered_fullname = info.get_fullname().to_string();
        if let Err(e) = daemon.register(info) {
            let _ = daemon.shutdown();
            return Err(format!("mDNS register failed: {}", e));
        }

        Ok(Self {
            daemon: Some(daemon),
            registered_fullname,
        })
    }

    pub fn stop(mut self) {
        self.shutdown_inner();
    }

    fn shutdown_inner(&mut self) {
        if let Some(daemon) = self.daemon.take() {
            if let Ok(rx) = daemon.unregister(&self.registered_fullname) {
                let _ = rx.recv_timeout(Duration::from_millis(200));
            }
            if let Ok(rx) = daemon.shutdown() {
                let _ = rx.recv_timeout(Duration::from_millis(300));
            }
        }
    }
}

impl Drop for MdnsHandle {
    fn drop(&mut self) {
        self.shutdown_inner();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_instance_name_respects_63_byte_limit_and_fallback() {
        assert_eq!(sanitize_instance_name("   "), "MiniCat");
        assert_eq!(sanitize_instance_name("Mac.Book\\Pro"), "Mac Book Pro");
        let long_cjk = "猫".repeat(40);
        let sanitized = sanitize_instance_name(&long_cjk);
        assert!(sanitized.len() <= 63);
        assert!(!sanitized.is_empty());
    }

    #[test]
    fn enumerate_lan_ipv4s_runs_without_loopback_or_link_local() {
        let ips = enumerate_lan_ipv4s();
        for ip in ips {
            assert!(!ip.is_loopback());
            assert!(!ip.is_link_local());
            assert!(!ip.is_unspecified());
            assert!(!ip.is_multicast());
        }
    }
}
