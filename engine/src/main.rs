//! Native worker: newline-delimited JSON requests on stdin, one response line each on stdout.
use std::io::{self, BufRead, Write};

fn main() {
    let stdin = io::stdin();
    let mut stdout = io::stdout().lock();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let frame = plants_engine::worker::respond_frame(&line);
        if stdout.write_all(&frame).and_then(|_| stdout.flush()).is_err() {
            break;
        }
    }
}
