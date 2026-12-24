//! Device enrolment.
//!
//! A fresh install has no token, and nobody is going to paste one in. So the
//! first time the app has something to send, it asks the Worker for a token. The
//! Worker mints one, stores only its SHA-256, and answers with the token and the
//! device id. The token can do exactly one thing: append log rows for that one
//! device. It cannot read, and the Worker can switch it off.
//!
//! Nothing personal goes with the request: a label the app makes up, and its
//! version.

use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Deserialize)]
pub struct Enrolled {
    pub device_id: String,
    pub token: String,
    #[serde(default)]
    pub daily_cap: Option<i64>,
}

#[derive(Serialize)]
struct EnrollBody<'a> {
    schema: u32,
    label: &'a str,
    app_version: &'a str,
}

pub fn enrol(enroll_url: &str, label: &str) -> Result<Enrolled, String> {
    let body = EnrollBody {
        schema: 1,
        label,
        app_version: env!("CARGO_PKG_VERSION"),
    };
    let response = ureq::post(enroll_url)
        .set("content-type", "application/json")
        .timeout(Duration::from_secs(30))
        .send_json(&body);
    match response {
        Ok(resp) => resp
            .into_json::<Enrolled>()
            .map_err(|e| format!("decode enrolment: {e}")),
        Err(ureq::Error::Status(code, resp)) => {
            let detail = resp.into_string().unwrap_or_default();
            let short: String = detail.chars().take(200).collect();
            Err(format!("enrol refused ({code}): {short}"))
        }
        Err(e) => Err(format!("enrol failed: {e}")),
    }
}
